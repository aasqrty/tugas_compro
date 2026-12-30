package storage

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// Uploader mendefinisikan kontrak penyimpanan objek untuk file unggahan aplikasi.
type Uploader interface {
	Upload(filename string, contentType string, data []byte) (string, error)
}

// LocalUploader menyimpan file unggahan ke disk lokal (default mode development).
type LocalUploader struct {
	BaseDir   string
	URLPrefix string
}

func (l *LocalUploader) Upload(filename string, _ string, data []byte) (string, error) {
	safeName := filepath.Base(strings.TrimSpace(filename))
	if safeName == "" || safeName == "." || safeName == ".." {
		return "", fmt.Errorf("nama file tidak valid")
	}

	if err := os.MkdirAll(l.BaseDir, 0o755); err != nil {
		return "", fmt.Errorf("gagal menyiapkan folder penyimpanan lokal: %w", err)
	}

	destPath := filepath.Join(l.BaseDir, safeName)
	if err := os.WriteFile(destPath, data, 0o644); err != nil {
		return "", fmt.Errorf("gagal menyimpan file gambar ke disk lokal: %w", err)
	}

	prefix := strings.TrimRight(l.URLPrefix, "/")
	return prefix + "/" + safeName, nil
}

// S3Uploader mengunggah objek ke Cloud Object Storage yang kompatibel dengan S3
// (AWS S3, Cloudflare R2, MinIO) menggunakan AWS Signature Version 4 tanpa ketergantungan berat.
type S3Uploader struct {
	Endpoint      string
	Bucket        string
	Region        string
	AccessKey     string
	SecretKey     string
	PublicBaseURL string
	HTTPClient    *http.Client
}

func NewS3UploaderFromEnv() (*S3Uploader, error) {
	bucket := strings.TrimSpace(os.Getenv("S3_BUCKET"))
	accessKey := strings.TrimSpace(os.Getenv("S3_ACCESS_KEY"))
	secretKey := strings.TrimSpace(os.Getenv("S3_SECRET_KEY"))
	endpoint := strings.TrimRight(strings.TrimSpace(os.Getenv("S3_ENDPOINT")), "/")
	region := strings.TrimSpace(os.Getenv("S3_REGION"))
	publicBase := strings.TrimRight(strings.TrimSpace(os.Getenv("S3_PUBLIC_BASE_URL")), "/")

	if bucket == "" || accessKey == "" || secretKey == "" {
		return nil, fmt.Errorf("konfigurasi S3 belum lengkap (S3_BUCKET, S3_ACCESS_KEY, dan S3_SECRET_KEY wajib diisi)")
	}

	if region == "" {
		if strings.Contains(strings.ToLower(endpoint), "r2.cloudflarestorage.com") {
			region = "auto"
		} else {
			region = "ap-southeast-1"
		}
	}

	return &S3Uploader{
		Endpoint:      endpoint,
		Bucket:        bucket,
		Region:        region,
		AccessKey:     accessKey,
		SecretKey:     secretKey,
		PublicBaseURL: publicBase,
		HTTPClient:    &http.Client{Timeout: 30 * time.Second},
	}, nil
}

func (s *S3Uploader) Upload(filename string, contentType string, data []byte) (string, error) {
	safeName := filepath.Base(strings.TrimSpace(filename))
	if safeName == "" || safeName == "." || safeName == ".." {
		return "", fmt.Errorf("nama file tidak valid")
	}
	if strings.TrimSpace(contentType) == "" {
		contentType = "application/octet-stream"
	}

	objectKey := "complaints/" + safeName

	var targetURL string
	if s.Endpoint != "" {
		targetURL = fmt.Sprintf("%s/%s/%s", s.Endpoint, s.Bucket, objectKey)
	} else {
		targetURL = fmt.Sprintf("https://%s.s3.%s.amazonaws.com/%s", s.Bucket, s.Region, objectKey)
	}

	parsedURL, err := url.Parse(targetURL)
	if err != nil {
		return "", fmt.Errorf("S3 endpoint URL tidak valid: %w", err)
	}

	now := time.Now().UTC()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	payloadHash := sha256Hex(data)

	req, err := http.NewRequest(http.MethodPut, parsedURL.String(), bytes.NewReader(data))
	if err != nil {
		return "", fmt.Errorf("gagal menyiapkan request S3: %w", err)
	}

	req.ContentLength = int64(len(data))
	req.Header.Set("Content-Type", contentType)
	req.Header.Set("X-Amz-Date", amzDate)
	req.Header.Set("X-Amz-Content-Sha256", payloadHash)

	authHeader := signAWSV4(
		http.MethodPut,
		parsedURL,
		map[string]string{
			"content-type":         contentType,
			"host":                 parsedURL.Host,
			"x-amz-content-sha256": payloadHash,
			"x-amz-date":           amzDate,
		},
		payloadHash,
		s.AccessKey,
		s.SecretKey,
		dateStamp,
		s.Region,
		"s3",
	)
	req.Header.Set("Authorization", authHeader)

	client := s.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 30 * time.Second}
	}

	resp, err := client.Do(req)
	if err != nil {
		return "", fmt.Errorf("gagal mengunggah objek ke cloud storage: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		respBody, _ := io.ReadAll(io.LimitReader(resp.Body, 2048))
		return "", fmt.Errorf("cloud storage menolak unggahan (HTTP %d): %s", resp.StatusCode, strings.TrimSpace(string(respBody)))
	}

	if s.PublicBaseURL != "" {
		return s.PublicBaseURL + "/" + objectKey, nil
	}
	return targetURL, nil
}

// NewUploader memilih adapter penyimpanan berdasarkan env STORAGE_PROVIDER ("s3" atau default "local").
func NewUploader() (Uploader, error) {
	provider := strings.ToLower(strings.TrimSpace(os.Getenv("STORAGE_PROVIDER")))
	switch provider {
	case "s3":
		return NewS3UploaderFromEnv()
	case "", "local":
		return &LocalUploader{
			BaseDir:   filepath.Join(".", "uploads", "complaints"),
			URLPrefix: "/uploads/complaints",
		}, nil
	default:
		return nil, fmt.Errorf("STORAGE_PROVIDER tidak didukung: %s (gunakan 'local' atau 's3')", provider)
	}
}

// UploadComplaintImage mengunggah foto bukti keluhan melalui adapter aktif (Cloud S3/R2/MinIO atau Lokal).
func UploadComplaintImage(filename string, contentType string, data []byte) (string, error) {
	uploader, err := NewUploader()
	if err != nil {
		return "", err
	}
	return uploader.Upload(filename, contentType, data)
}

// IsAllowedComplaintImageURL memvalidasi apakah URL bukti keluhan berasal dari path lokal resmi
// atau domain publik Cloud Object Storage (S3_PUBLIC_BASE_URL).
func IsAllowedComplaintImageURL(raw string) bool {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return false
	}

	const localPrefix = "/uploads/complaints/"
	if strings.HasPrefix(trimmed, localPrefix) {
		filename := strings.TrimPrefix(trimmed, localPrefix)
		return filename != "" && !strings.Contains(filename, "..") && !strings.ContainsAny(filename, "/\\")
	}

	if strings.HasPrefix(strings.ToLower(trimmed), "https://") && !strings.Contains(trimmed, "..") {
		publicBase := strings.TrimRight(strings.TrimSpace(os.Getenv("S3_PUBLIC_BASE_URL")), "/")
		if publicBase != "" && strings.HasPrefix(strings.ToLower(publicBase), "https://") {
			if strings.HasPrefix(trimmed, publicBase+"/") {
				rest := strings.TrimPrefix(trimmed, publicBase+"/")
				return rest != ""
			}
		}

		if strings.EqualFold(strings.TrimSpace(os.Getenv("STORAGE_PROVIDER")), "s3") {
			bucket := strings.TrimSpace(os.Getenv("S3_BUCKET"))
			endpoint := strings.TrimRight(strings.TrimSpace(os.Getenv("S3_ENDPOINT")), "/")
			region := strings.TrimSpace(os.Getenv("S3_REGION"))
			if region == "" {
				region = "ap-southeast-1"
			}
			if endpoint != "" && bucket != "" && strings.HasPrefix(strings.ToLower(endpoint), "https://") {
				prefix := fmt.Sprintf("%s/%s/", endpoint, bucket)
				if strings.HasPrefix(trimmed, prefix) {
					return strings.TrimPrefix(trimmed, prefix) != ""
				}
			}
			if bucket != "" {
				awsPrefix := fmt.Sprintf("https://%s.s3.%s.amazonaws.com/", bucket, region)
				if strings.HasPrefix(trimmed, awsPrefix) {
					return strings.TrimPrefix(trimmed, awsPrefix) != ""
				}
			}
		}
	}

	return false
}

func sha256Hex(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func hmacSHA256(key []byte, msg string) []byte {
	mac := hmac.New(sha256.New, key)
	_, _ = mac.Write([]byte(msg))
	return mac.Sum(nil)
}

func encodeS3URIPath(rawPath string) string {
	if rawPath == "" {
		return "/"
	}
	segments := strings.Split(rawPath, "/")
	encoded := make([]string, len(segments))
	for i, seg := range segments {
		esc := url.PathEscape(seg)
		esc = strings.ReplaceAll(esc, "+", "%20")
		encoded[i] = esc
	}
	res := strings.Join(encoded, "/")
	if !strings.HasPrefix(res, "/") {
		res = "/" + res
	}
	return res
}

func signAWSV4(
	method string,
	u *url.URL,
	headers map[string]string,
	payloadHash string,
	accessKey string,
	secretKey string,
	dateStamp string,
	region string,
	service string,
) string {
	keys := make([]string, 0, len(headers))
	for k := range headers {
		keys = append(keys, strings.ToLower(strings.TrimSpace(k)))
	}
	sort.Strings(keys)

	var canonicalHeaders strings.Builder
	for _, k := range keys {
		canonicalHeaders.WriteString(k)
		canonicalHeaders.WriteByte(':')
		canonicalHeaders.WriteString(strings.TrimSpace(headers[k]))
		canonicalHeaders.WriteByte('\n')
	}
	signedHeaders := strings.Join(keys, ";")

	canonicalURI := encodeS3URIPath(u.Path)
	canonicalQuery := u.Query().Encode()

	canonicalRequest := strings.Join([]string{
		method,
		canonicalURI,
		canonicalQuery,
		canonicalHeaders.String(),
		signedHeaders,
		payloadHash,
	}, "\n")

	credentialScope := fmt.Sprintf("%s/%s/%s/aws4_request", dateStamp, region, service)
	stringToSign := strings.Join([]string{
		"AWS4-HMAC-SHA256",
		headers["x-amz-date"],
		credentialScope,
		sha256Hex([]byte(canonicalRequest)),
	}, "\n")

	kDate := hmacSHA256([]byte("AWS4"+secretKey), dateStamp)
	kRegion := hmacSHA256(kDate, region)
	kService := hmacSHA256(kRegion, service)
	kSigning := hmacSHA256(kService, "aws4_request")
	signature := hex.EncodeToString(hmacSHA256(kSigning, stringToSign))

	return fmt.Sprintf(
		"AWS4-HMAC-SHA256 Credential=%s/%s, SignedHeaders=%s, Signature=%s",
		accessKey,
		credentialScope,
		signedHeaders,
		signature,
	)
}
