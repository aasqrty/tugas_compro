import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  Image as ImageIcon,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataTable, type ColumnDef } from "@/components/ui/DataTable";
import apiClient from "@/lib/axios";
import { formatDateID } from "@/lib/date";
import { useAuthStore } from "@/stores/auth-store";
import { useContracts } from "@/features/contracts/hooks/useContracts";
import {
  createMasterItem,
  fetchMasterItems,
  type MasterDataItem,
} from "@/features/master-data/api/master.api";
import {
  fetchBuildingsByProperty,
  fetchUnitsByProperty,
} from "@/features/properties/api/property.api";
import { usePropertiesList } from "@/features/properties/hooks/useProperties";
import type {
  BuildingItem,
  UnitItem,
} from "@/features/properties/types/property.types";
import {
  createStaffRequest,
  type StaffRequestItem,
} from "@/features/staff-requests/api/staff-request.api";
import {
  DeleteStaffRequestDialog,
  StaffRequestStatusCell,
} from "@/features/staff-requests/components/StaffRequestStatusCell";
import {
  parseStaffRequestPayload,
  useStaffModuleRequests,
} from "@/features/staff-requests/hooks/useStaffModuleRequests";
import {
  resolveComplaintImageUrl,
  uploadComplaintDraftImage,
  uploadComplaintImage,
} from "../api/complaint.api";
import {
  useComplaintMutations,
  useComplaintsPaginated,
} from "../hooks/useComplaints";
import type {
  ComplaintItem,
  ComplaintSeverity,
} from "../types/complaint.types";

type ComplaintTableRow = ComplaintItem & {
  _requestMeta?: {
    variant: "CREATE_PENDING" | "CREATE_REJECTED" | "TARGET_PENDING";
    request: StaffRequestItem;
  };
};

interface RegisteredResidentOption {
  customerId?: string;
  name: string;
  isPrimary: boolean;
  contractNumber?: string;
}

const EMPTY_BUILDINGS: BuildingItem[] = [];
const EMPTY_UNITS: UnitItem[] = [];
const EMPTY_MASTER_CATEGORIES: MasterDataItem[] = [];

const STANDARD_COMPLAINT_CATEGORIES = [
  {
    typeCode: "CMP-FAC",
    typeName: "Kerusakan Fasilitas",
    description:
      "AC, keran/selang bocor, pintu, perabot, atau fasilitas fisik rusak.",
  },
  {
    typeCode: "CMP-UTL",
    typeName: "Utilitas (Listrik, Air & Wi-Fi)",
    description: "Gangguan listrik, pasokan air, dan jaringan internet/Wi-Fi.",
  },
  {
    typeCode: "CMP-CLN",
    typeName: "Kebersihan & Hama",
    description:
      "Tikus, kecoa, serangga, sampah, bau, atau kebersihan area.",
  },
  {
    typeCode: "CMP-CMF",
    typeName: "Kenyamanan & Ketertiban",
    description: "Kebisingan, asap rokok, parkir, atau ketertiban penghuni.",
  },
  {
    typeCode: "CMP-SEC",
    typeName: "Keamanan & Akses",
    description: "Gerbang, kartu akses, CCTV, atau laporan kehilangan.",
  },
  {
    typeCode: "CMP-ADM",
    typeName: "Administrasi & Layanan",
    description: "Kendala tagihan, kontrak, check-in/out, atau layanan staf.",
  },
  {
    typeCode: "CMP-OTH",
    typeName: "Lainnya",
    description: "Keluhan operasional lain di luar kategori utama.",
  },
] as const;

const CATEGORY_KEYWORD_RULES: Array<{ matchLabel: string; keywords: string[] }> =
  [
    {
      matchLabel: "kebersihan",
      keywords: [
        "tikus",
        "kecoa",
        "semut",
        "nyamuk",
        "serangga",
        "hewan",
        "kucing",
        "cicak",
        "rayap",
        "kotor",
        "bau",
        "sampah",
        "jorok",
      ],
    },
    {
      matchLabel: "utilitas",
      keywords: [
        "listrik",
        "mati lampu",
        "token",
        "colokan",
        "stop kontak",
        "wifi",
        "wi-fi",
        "internet",
        "sinyal",
        "air mati",
        "air keruh",
        "air kecil",
        "pompa",
      ],
    },
    {
      matchLabel: "kenyamanan",
      keywords: [
        "berisik",
        "ribut",
        "bising",
        "gaduh",
        "musik",
        "lagu",
        "volume",
        "rokok",
        "asap",
        "parkir",
        "tetangga",
        "tamu",
        "tenang",
      ],
    },
    {
      matchLabel: "keamanan",
      keywords: [
        "gerbang",
        "kartu akses",
        "cctv",
        "hilang",
        "maling",
        "pencurian",
        "satpam",
        "security",
        "gembok",
      ],
    },
    {
      matchLabel: "administrasi",
      keywords: [
        "tagihan",
        "invoice",
        "bayar",
        "pembayaran",
        "kontrak",
        "check-in",
        "checkout",
        "deposit",
        "staff",
        "pelayanan",
      ],
    },
    {
      matchLabel: "kerusakan",
      keywords: [
        "ac",
        "bocor",
        "selang",
        "keran",
        "kran",
        "shower",
        "wc",
        "kloset",
        "toilet",
        "pintu",
        "jendela",
        "kasur",
        "lemari",
        "lampu",
        "rusak",
        "pecah",
        "macet",
      ],
    },
  ];

function getMasterCategoryLabel(cat: MasterDataItem): string {
  const raw = cat as MasterDataItem & { categoryName?: string };
  return (raw.name || raw.typeName || raw.categoryName || "").trim();
}

function suggestMasterCategory(
  text: string,
  categories: MasterDataItem[]
): MasterDataItem | null {
  const lower = text.trim().toLowerCase();
  if (lower.length < 3 || categories.length === 0) return null;

  for (const rule of CATEGORY_KEYWORD_RULES) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      const matched = categories.find((cat) =>
        getMasterCategoryLabel(cat).toLowerCase().includes(rule.matchLabel)
      );
      if (matched) return matched;
    }
  }
  return null;
}

function normalizeSeverity(raw?: unknown): ComplaintSeverity {
  const s = String(raw ?? "MEDIUM").toUpperCase();
  if (s === "LOW" || s === "HIGH" || s === "CRITICAL") return s;
  return "MEDIUM";
}

function isDeletableComplaintStatus(status?: string): boolean {
  const upper = (status ?? "").trim().toUpperCase();
  return upper === "RESOLVED" || upper === "CLOSED" || upper === "CANCELLED";
}

function buildSyntheticComplaintRow(
  req: StaffRequestItem,
  variant: "CREATE_PENDING" | "CREATE_REJECTED"
): ComplaintTableRow {
  const p = parseStaffRequestPayload<Record<string, unknown>>(req.payloadJson);
  const rawImageUrl =
    typeof p.imageUrl === "string" && p.imageUrl.trim() !== ""
      ? p.imageUrl.trim()
      : null;

  return {
    id: `sr-${req.id}`,
    ticketNumber:
      variant === "CREATE_PENDING" ? "PENGAJUAN BARU" : "PENGAJUAN DITOLAK",
    propertyId: req.propertyId,
    propertyName: req.propertyName,
    categoryName: String(p.categoryName ?? "Keluhan"),
    reporterName: String(p.reporterName ?? req.requesterName),
    unitCode: String(p.unitCode ?? "-"),
    severity: normalizeSeverity(p.severity),
    description: String(p.description ?? req.summary),
    status: "OPEN",
    createdAt: req.createdDate,
    imageUrl: rawImageUrl,
    _requestMeta: { variant, request: req },
  };
}

export default function ComplaintsPage() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const isAdmin = useAuthStore((state) => state.hasRole(["ADMIN"]));
  const assignedPropertyId =
    !isAdmin && user?.assignedPropertyId
      ? String(user.assignedPropertyId)
      : activePropertyId;

  const { data: properties = [] } = usePropertiesList();
  const [propertyFilter, setPropertyFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const {
    isStaff,
    isRequestsLoading,
    pendingCreateRequests,
    rejectedCreateRequests,
    pendingTargetRequests,
    deletingRequest,
    setDeletingRequest,
    confirmDeleteRequest,
    isDeletingRequest,
    deleteError,
    clearDeleteError,
  } = useStaffModuleRequests("COMPLAINT");

  const { data: complaintPage, isLoading } = useComplaintsPaginated({
    propertyId: isAdmin ? propertyFilter : assignedPropertyId,
    page,
    limit,
  });
  const complaints = useMemo(
    () => complaintPage?.items ?? [],
    [complaintPage]
  );

  // Ambil daftar kategori keluhan resmi dari Master Data (selalu fresh)
  const {
    data: rawMasterCategories = EMPTY_MASTER_CATEGORIES,
    isLoading: isCategoriesLoading,
    refetch: refetchCategories,
  } = useQuery({
    queryKey: ["master", "complaint-categories"],
    queryFn: () => fetchMasterItems("complaint-categories"),
    staleTime: 0,
    refetchOnMount: "always",
  });

  const activeMasterCategories = useMemo(
    () => rawMasterCategories.filter((cat) => cat.isActive !== false),
    [rawMasterCategories]
  );

  const missingStandardCategories = useMemo(() => {
    const existingNames = new Set(
      rawMasterCategories.map((c) => getMasterCategoryLabel(c).toLowerCase())
    );
    return STANDARD_COMPLAINT_CATEGORIES.filter(
      (std) => !existingNames.has(std.typeName.toLowerCase())
    );
  }, [rawMasterCategories]);

  const [seedingCategories, setSeedingCategories] = useState(false);

  const handleSeedStandardCategories = async () => {
    if (!isAdmin || seedingCategories || missingStandardCategories.length === 0)
      return;
    try {
      setSeedingCategories(true);
      setCreateModalError(null);
      for (const cat of missingStandardCategories) {
        await createMasterItem("complaint-categories", {
          typeCode: cat.typeCode,
          typeName: cat.typeName,
          description: cat.description,
          isActive: true,
        });
      }
      await queryClient.invalidateQueries({
        queryKey: ["master", "complaint-categories"],
      });
      await queryClient.invalidateQueries({
        queryKey: ["master-complaints"],
      });
    } catch (err) {
      setCreateModalError(
        err instanceof Error
          ? err.message
          : "Gagal menambahkan kategori standar ke Master Data."
      );
    } finally {
      setSeedingCategories(false);
    }
  };

  const { createMutation, resolveMutation } = useComplaintMutations();

  const deleteComplaintMutation = useMutation({
    mutationFn: async (complaintId: string) => {
      await apiClient.delete(`/complaints/${complaintId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["complaints"] });
      void queryClient.invalidateQueries({ queryKey: ["master-complaints"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["trash-dependencies"] });
    },
  });

  const propertyMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of properties) {
      map[p.id] = p.name;
    }
    return map;
  }, [properties]);

  const [openCreate, setOpenCreate] = useState(false);
  const [modalPropertyId, setModalPropertyId] = useState<string>("");
  const [modalBuildingId, setModalBuildingId] = useState<string>("ALL");
  const [selectedUnitId, setSelectedUnitId] = useState<string>("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("");
  const [reporterName, setReporterName] = useState("");
  const [severity, setSeverity] = useState<ComplaintSeverity>("MEDIUM");
  const [description, setDescription] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [createModalError, setCreateModalError] = useState<string | null>(null);

  const [previewModalUrl, setPreviewModalUrl] = useState<string | null>(null);

  const [resolvingTicket, setResolvingTicket] = useState<ComplaintItem | null>(
    null
  );
  const [deletingComplaint, setDeletingComplaint] =
    useState<ComplaintItem | null>(null);
  const [investigationNotes, setInvestigationNotes] = useState("");
  const [resolutionSummary, setResolutionSummary] = useState("");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [requestNotice, setRequestNotice] = useState<string | null>(null);
  const [isSubmittingRequest, setIsSubmittingRequest] = useState(false);

  const resolvedCreatePropertyId = isAdmin
    ? modalPropertyId ||
    (propertyFilter !== "ALL"
      ? propertyFilter
      : properties[0]?.id ?? activePropertyId)
    : assignedPropertyId;

  const {
    data: modalBuildings = EMPTY_BUILDINGS,
    isLoading: isModalBuildingsLoading,
  } = useQuery({
    queryKey: ["buildings", resolvedCreatePropertyId],
    queryFn: () => fetchBuildingsByProperty(resolvedCreatePropertyId),
    enabled: openCreate && Boolean(resolvedCreatePropertyId),
    staleTime: 5 * 60 * 1000,
  });

  const { data: modalUnits = EMPTY_UNITS, isLoading: isModalUnitsLoading } =
    useQuery({
      queryKey: ["units", resolvedCreatePropertyId],
      queryFn: () => fetchUnitsByProperty(resolvedCreatePropertyId),
      enabled: openCreate && Boolean(resolvedCreatePropertyId),
      staleTime: 60 * 1000,
    });

  const { data: modalContracts = [] } = useContracts(resolvedCreatePropertyId);

  const registeredResidentsByUnitCode = useMemo(() => {
    const map: Record<string, RegisteredResidentOption[]> = {};

    const addOption = (code: string, option: RegisteredResidentOption) => {
      const key = code.trim().toUpperCase();
      if (!key || !option.name.trim()) return;
      if (!map[key]) map[key] = [];
      const exists = map[key].some(
        (item) => item.name.toLowerCase() === option.name.trim().toLowerCase()
      );
      if (!exists) {
        map[key].push({ ...option, name: option.name.trim() });
      }
    };

    for (const c of modalContracts) {
      if (c.contractStatus !== "ACTIVE" || !c.unitCode) continue;
      for (const m of c.members ?? []) {
        if (m.customerName) {
          const rawMember = m as unknown as Record<string, unknown>;
          const cid =
            typeof rawMember.customerId === "string" ||
              typeof rawMember.customerId === "number"
              ? String(rawMember.customerId)
              : undefined;
          addOption(c.unitCode, {
            customerId: cid,
            name: m.customerName,
            isPrimary: Boolean(m.isPrimary),
            contractNumber: c.contractNumber,
          });
        }
      }
    }

    for (const u of modalUnits) {
      if (u.unitCode && u.currentTenantName) {
        addOption(u.unitCode, {
          name: u.currentTenantName,
          isPrimary: true,
        });
      }
    }

    return map;
  }, [modalContracts, modalUnits]);

  const hasUnassignedUnits = useMemo(
    () => modalUnits.some((u) => !u.buildingId),
    [modalUnits]
  );

  const filteredModalUnits = useMemo(() => {
    if (modalBuildingId === "ALL") return modalUnits;
    if (modalBuildingId === "UNASSIGNED") {
      return modalUnits.filter((u) => !u.buildingId);
    }
    return modalUnits.filter((u) => u.buildingId === modalBuildingId);
  }, [modalUnits, modalBuildingId]);

  const selectedUnit = useMemo(
    () => modalUnits.find((u) => u.id === selectedUnitId) ?? null,
    [modalUnits, selectedUnitId]
  );

  const validReportersForUnit = useMemo(() => {
    if (!selectedUnit?.unitCode) return [];
    return (
      registeredResidentsByUnitCode[selectedUnit.unitCode.trim().toUpperCase()] ??
      []
    );
  }, [selectedUnit, registeredResidentsByUnitCode]);

  const selectedReporterObj = useMemo(() => {
    if (!reporterName.trim()) return null;
    return (
      validReportersForUnit.find(
        (r) => r.name.toLowerCase() === reporterName.trim().toLowerCase()
      ) ?? null
    );
  }, [reporterName, validReportersForUnit]);

  const selectedMasterCategory = useMemo(
    () =>
      activeMasterCategories.find((c) => c.id === selectedCategoryId) ?? null,
    [activeMasterCategories, selectedCategoryId]
  );

  const suggestedCategory = useMemo(
    () => suggestMasterCategory(description, activeMasterCategories),
    [description, activeMasterCategories]
  );

  const displayComplaints = useMemo<ComplaintTableRow[]>(() => {
    if (!isStaff) return complaints;

    const pendingRows =
      page === 1
        ? pendingCreateRequests.map((req) =>
          buildSyntheticComplaintRow(req, "CREATE_PENDING")
        )
        : [];
    const rejectedRows =
      page === 1
        ? rejectedCreateRequests.map((req) =>
          buildSyntheticComplaintRow(req, "CREATE_REJECTED")
        )
        : [];
    const mappedExisting = complaints.map<ComplaintTableRow>((row) => {
      const matched = pendingTargetRequests.find(
        (r) => String(r.targetEntityId ?? "") === row.id
      );
      if (!matched) return row;
      return {
        ...row,
        _requestMeta: {
          variant: "TARGET_PENDING",
          request: matched,
        },
      };
    });

    return [...pendingRows, ...rejectedRows, ...mappedExisting];
  }, [
    isStaff,
    page,
    complaints,
    pendingCreateRequests,
    rejectedCreateRequests,
    pendingTargetRequests,
  ]);

  const resetCreateForm = () => {
    setModalBuildingId("ALL");
    setSelectedUnitId("");
    setSelectedCategoryId("");
    setReporterName("");
    setSeverity("MEDIUM");
    setDescription("");
    setCreateModalError(null);
    setImageFile(null);
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImagePreview(null);
  };

  const handleOpenCreateChange = (nextOpen: boolean) => {
    setOpenCreate(nextOpen);
    if (nextOpen) {
      void refetchCategories();
    } else {
      resetCreateForm();
    }
  };

  const handleModalPropertyChange = (nextPropId: string) => {
    setModalPropertyId(nextPropId);
    setModalBuildingId("ALL");
    setSelectedUnitId("");
    setReporterName("");
    setCreateModalError(null);
  };

  const handleModalBuildingChange = (nextBldId: string) => {
    setModalBuildingId(nextBldId);
    setSelectedUnitId("");
    setReporterName("");
    setCreateModalError(null);
  };

  const handleModalUnitChange = (nextUnitId: string) => {
    setSelectedUnitId(nextUnitId);
    setCreateModalError(null);
    const chosen = modalUnits.find((u) => u.id === nextUnitId);
    if (!chosen) {
      setReporterName("");
      return;
    }
    const residents =
      registeredResidentsByUnitCode[chosen.unitCode.trim().toUpperCase()] ?? [];
    const primary = residents.find((r) => r.isPrimary) ?? residents[0];
    setReporterName(primary ? primary.name : "");
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    if (!file) {
      setImageFile(null);
      setImagePreview(null);
      return;
    }
    if (!/\.(jpe?g|png|webp)$/i.test(file.name)) {
      const msg = "Format gambar harus JPG, JPEG, PNG, atau WEBP.";
      setCreateModalError(msg);
      setErrorBanner(msg);
      setImageFile(null);
      setImagePreview(null);
      e.target.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      const msg = "Ukuran gambar maksimal 5 MB.";
      setCreateModalError(msg);
      setErrorBanner(msg);
      setImageFile(null);
      setImagePreview(null);
      e.target.value = "";
      return;
    }
    setCreateModalError(null);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const handleResolveModalChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setResolvingTicket(null);
      setInvestigationNotes("");
      setResolutionSummary("");
    }
  };

  const isSaving =
    createMutation.isPending || uploadingImage || isSubmittingRequest;
  const isResolving = resolveMutation.isPending || isSubmittingRequest;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    if (!selectedUnit) {
      setCreateModalError("Pilih unit kamar yang terdaftar terlebih dahulu.");
      return;
    }
    if (!selectedReporterObj) {
      setCreateModalError(
        "Nama pelapor harus dipilih dari penghuni aktif yang terdaftar pada unit ini."
      );
      return;
    }
    if (!selectedMasterCategory) {
      setCreateModalError(
        "Pilih kategori keluhan dari Master Data terlebih dahulu."
      );
      return;
    }
    if (!description.trim()) {
      setCreateModalError("Deskripsi keluhan wajib diisi.");
      return;
    }

    const validUnitCode = selectedUnit.unitCode;
    const cleanReporter = selectedReporterObj.name;
    const categoryLabel = getMasterCategoryLabel(selectedMasterCategory);

    try {
      setErrorBanner(null);
      setCreateModalError(null);
      clearDeleteError();
      setRequestNotice(null);

      if (!isAdmin) {
        setIsSubmittingRequest(true);
        let draftImageUrl: string | undefined;
        if (imageFile) {
          setUploadingImage(true);
          const uploaded = await uploadComplaintDraftImage(imageFile);
          draftImageUrl = uploaded.imageUrl;
          setUploadingImage(false);
        }

        await createStaffRequest({
          propertyId: assignedPropertyId,
          entityType: "COMPLAINT",
          actionType: "CREATE",
          summary: `Keluhan Unit ${validUnitCode} - ${categoryLabel} (${cleanReporter})`,
          payload: {
            propertyId: assignedPropertyId,
            complaintCategoryId: selectedMasterCategory.id,
            categoryName: categoryLabel,
            ...(selectedReporterObj.customerId
              ? { reporterCustomerId: selectedReporterObj.customerId }
              : {}),
            reporterName: cleanReporter,
            unitCode: validUnitCode,
            severity,
            description: description.trim(),
            ...(draftImageUrl ? { imageUrl: draftImageUrl } : {}),
          },
        });
        await queryClient.invalidateQueries({ queryKey: ["staff-requests"] });
        setRequestNotice(
          "Pengajuan keluhan berhasil dikirim ke Admin (PENDING)."
        );
        handleOpenCreateChange(false);
        return;
      }

      const created = await createMutation.mutateAsync({
        propertyId: resolvedCreatePropertyId,
        complaintCategoryId: selectedMasterCategory.id,
        categoryName: categoryLabel,
        ...(selectedReporterObj.customerId
          ? { reporterCustomerId: selectedReporterObj.customerId }
          : {}),
        reporterName: cleanReporter,
        unitCode: validUnitCode,
        severity,
        description: description.trim(),
      });

      if (imageFile && created?.id) {
        setUploadingImage(true);
        await uploadComplaintImage(created.id, imageFile);
        await queryClient.invalidateQueries({ queryKey: ["complaints"] });
        await queryClient.invalidateQueries({
          queryKey: ["master-complaints"],
        });
      }

      handleOpenCreateChange(false);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal menyimpan keluhan.";
      setCreateModalError(msg);
      setErrorBanner(msg);
    } finally {
      setUploadingImage(false);
      setIsSubmittingRequest(false);
    }
  };

  const handleResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvingTicket || isResolving) return;
    if (!resolutionSummary.trim()) return;
    try {
      setErrorBanner(null);
      clearDeleteError();
      setRequestNotice(null);

      if (!isAdmin) {
        setIsSubmittingRequest(true);
        await createStaffRequest({
          propertyId: resolvingTicket.propertyId || assignedPropertyId,
          entityType: "COMPLAINT",
          actionType: "RESOLVE",
          targetEntityId: resolvingTicket.id,
          summary: `Pengajuan penyelesaian keluhan ${resolvingTicket.ticketNumber}`,
          payload: {
            resolutionSummary: resolutionSummary.trim(),
          },
        });
        await queryClient.invalidateQueries({ queryKey: ["staff-requests"] });
        setRequestNotice(
          "Pengajuan penyelesaian keluhan berhasil dikirim ke Admin (PENDING)."
        );
        handleResolveModalChange(false);
        return;
      }

      await resolveMutation.mutateAsync({
        id: resolvingTicket.id,
        investigationNotes: investigationNotes.trim(),
        resolutionSummary: resolutionSummary.trim(),
      });
      await queryClient.invalidateQueries({ queryKey: ["master-complaints"] });
      handleResolveModalChange(false);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menyelesaikan keluhan."
      );
    } finally {
      setIsSubmittingRequest(false);
    }
  };

  const columns: ColumnDef<ComplaintTableRow>[] = [
    {
      key: "ticket",
      header: "Tiket & Tanggal",
      render: (row) => {
        const propLabel = row.propertyName || propertyMap[row.propertyId];
        return (
          <div>
            <p className="font-semibold">{row.ticketNumber}</p>
            <p className="text-xs text-muted-foreground">
              {row.categoryName}
              {isAdmin && propLabel ? ` • ${propLabel}` : ""}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {formatDateID(row.createdAt)}
            </p>
          </div>
        );
      },
    },
    {
      key: "detail",
      header: "Pelapor & Keluhan",
      render: (row) => (
        <div>
          <p className="font-medium">
            Unit {row.unitCode} — {row.reporterName}
          </p>
          <p className="max-w-xs truncate text-xs text-muted-foreground">
            {row.description}
          </p>
          {isAdmin && row.investigationNotes && (
            <p className="mt-1 text-[11px] text-amber-700">
              Investigasi: {row.investigationNotes}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "evidence",
      header: "Bukti Foto",
      render: (row) => {
        const imgSrc = resolveComplaintImageUrl(row.imageUrl);
        if (!imgSrc) {
          return (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <ImageIcon className="h-3.5 w-3.5" />-
            </span>
          );
        }
        return (
          <button
            type="button"
            onClick={() => setPreviewModalUrl(imgSrc)}
            className="group relative overflow-hidden rounded-md border border-[#E2E8F0]"
            title="Klik untuk memperbesar"
          >
            <img
              src={imgSrc}
              alt={`Bukti ${row.ticketNumber}`}
              className="h-11 w-14 object-cover transition-transform group-hover:scale-105"
            />
          </button>
        );
      },
    },
    {
      key: "severity",
      header: "Prioritas",
      render: (row) => <StatusBadge status={row.severity} />,
    },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <div>
          <StatusBadge status={row.status} />
          {row.resolvedDate && (
            <p className="mt-1 text-[11px] text-muted-foreground">
              Selesai: {formatDateID(row.resolvedDate)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Aksi",
      className: "text-right",
      render: (row) => {
        if (
          row._requestMeta?.variant === "CREATE_PENDING" ||
          row._requestMeta?.variant === "CREATE_REJECTED"
        ) {
          return <span className="text-xs text-muted-foreground">-</span>;
        }
        if (row._requestMeta?.variant === "TARGET_PENDING") {
          return (
            <Button size="sm" variant="outline" disabled>
              Menunggu Review
            </Button>
          );
        }
        return !isDeletableComplaintStatus(row.status) ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setErrorBanner(null);
              clearDeleteError();
              setRequestNotice(null);
              setResolvingTicket(row);
              setInvestigationNotes(
                isAdmin ? row.investigationNotes ?? "" : ""
              );
              setResolutionSummary("");
            }}
          >
            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
            {isAdmin ? "Selesaikan" : "Ajukan Selesai"}
          </Button>
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {row.resolutionSummary && (
              <span className="max-w-44 truncate text-xs text-muted-foreground">
                {row.resolutionSummary}
              </span>
            )}
            {isAdmin && (
              <Button
                size="sm"
                variant="outline"
                className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                disabled={deleteComplaintMutation.isPending}
                onClick={() => {
                  setErrorBanner(null);
                  setRequestNotice(null);
                  setDeletingComplaint(row);
                }}
              >
                <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                Hapus
              </Button>
            )}
          </div>
        );
      },
    },
    ...(isStaff
      ? [
        {
          key: "requestStatus",
          header: "Status Request",
          className: "text-right",
          render: (row: ComplaintTableRow) =>
            row._requestMeta ? (
              <StaffRequestStatusCell
                variant={row._requestMeta.variant}
                request={row._requestMeta.request}
                onDelete={(req) => {
                  clearDeleteError();
                  setDeletingRequest(req);
                }}
                isDeleting={isDeletingRequest}
              />
            ) : (
              <StaffRequestStatusCell variant="APPROVED" />
            ),
        },
      ]
      : []),
  ];

  const activeError = errorBanner || deleteError;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Resident Complaints
          </h1>
          <p className="text-sm text-muted-foreground">
            Pencatatan keluhan penghuni, bukti foto pendukung, dan penyelesaian
            tiket.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && (
            <select
              aria-label="Filter properti keluhan"
              value={propertyFilter}
              onChange={(e) => {
                setPropertyFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="ALL">Semua Properti</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}

          <Button
            onClick={() => {
              setErrorBanner(null);
              clearDeleteError();
              setRequestNotice(null);
              if (isAdmin) {
                setModalPropertyId(
                  propertyFilter !== "ALL"
                    ? propertyFilter
                    : properties[0]?.id ?? activePropertyId
                );
              }
              handleOpenCreateChange(true);
            }}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            {isAdmin ? "Laporkan Keluhan" : "Ajukan Keluhan"}
          </Button>
        </div>
      </div>

      {activeError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {activeError}
        </div>
      )}

      {requestNotice && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {requestNotice}
        </div>
      )}

      <DataTable
        columns={columns}
        data={displayComplaints}
        keyExtractor={(row) => row.id}
        isLoading={isLoading || isRequestsLoading}
        rowClassName={(row) =>
          row._requestMeta?.variant === "CREATE_PENDING" ||
            row._requestMeta?.variant === "TARGET_PENDING"
            ? "bg-amber-50/40"
            : undefined
        }
        emptyMessage="Belum ada keluhan tercatat."
        pagination={{
          page: complaintPage?.page ?? page,
          limit: complaintPage?.limit ?? limit,
          total: complaintPage?.total ?? complaints.length,
          onPageChange: setPage,
          onLimitChange: (nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          },
        }}
      />

      {/* Modal Laporkan Keluhan */}
      <Dialog open={openCreate} onOpenChange={handleOpenCreateChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {isAdmin
                ? "Laporkan Keluhan Penghuni"
                : "Ajukan Keluhan Penghuni"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3.5">
            {createModalError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {createModalError}
              </div>
            )}

            {/* Pilihan Berjenjang: Properti -> Gedung -> Unit -> Penghuni Terdaftar */}
            <div className="space-y-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              {isAdmin && properties.length > 0 && (
                <div className="space-y-1">
                  <Label htmlFor="complaintPropertySelect">Properti</Label>
                  <select
                    id="complaintPropertySelect"
                    value={resolvedCreatePropertyId}
                    onChange={(e) => handleModalPropertyChange(e.target.value)}
                    className="flex h-9 w-full rounded-lg border border-input bg-white px-2.5 text-sm"
                  >
                    {properties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.propertyCode
                          ? `${p.propertyCode} — ${p.name}`
                          : p.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="complaintBuildingSelect">Gedung</Label>
                  <select
                    id="complaintBuildingSelect"
                    value={modalBuildingId}
                    onChange={(e) => handleModalBuildingChange(e.target.value)}
                    disabled={isModalBuildingsLoading}
                    className="flex h-9 w-full rounded-lg border border-input bg-white px-2.5 text-sm disabled:opacity-60"
                  >
                    <option value="ALL">
                      {isModalBuildingsLoading
                        ? "Memuat gedung..."
                        : "Semua Gedung"}
                    </option>
                    {modalBuildings.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.buildingCode})
                      </option>
                    ))}
                    {hasUnassignedUnits && (
                      <option value="UNASSIGNED">Tanpa Gedung</option>
                    )}
                  </select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="complaintUnitSelect">Unit Kamar</Label>
                  <select
                    id="complaintUnitSelect"
                    value={selectedUnitId}
                    onChange={(e) => handleModalUnitChange(e.target.value)}
                    disabled={
                      isModalUnitsLoading || filteredModalUnits.length === 0
                    }
                    required
                    className="flex h-9 w-full rounded-lg border border-input bg-white px-2.5 text-sm disabled:opacity-60"
                  >
                    <option value="">
                      {isModalUnitsLoading
                        ? "Memuat unit..."
                        : filteredModalUnits.length === 0
                          ? "Belum ada unit terdaftar"
                          : "-- Pilih Unit --"}
                    </option>
                    {filteredModalUnits.map((u) => {
                      const unitResidents =
                        registeredResidentsByUnitCode[
                        u.unitCode.trim().toUpperCase()
                        ] ?? [];
                      const labelTenant =
                        unitResidents[0]?.name || u.currentTenantName;
                      return (
                        <option key={u.id} value={u.id}>
                          {u.unitCode} — {u.unitTypeName}
                          {labelTenant
                            ? ` (${labelTenant})`
                            : " (Belum berpenghuni)"}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="complaintReporterSelect">
                  Nama Pelapor (Penghuni Terdaftar)
                </Label>
                <select
                  id="complaintReporterSelect"
                  value={reporterName}
                  onChange={(e) => {
                    setReporterName(e.target.value);
                    setCreateModalError(null);
                  }}
                  disabled={!selectedUnit || validReportersForUnit.length === 0}
                  required
                  className="flex h-9 w-full rounded-lg border border-input bg-white px-2.5 text-sm disabled:bg-slate-100 disabled:text-slate-500"
                >
                  {!selectedUnit ? (
                    <option value="">-- Pilih unit terlebih dahulu --</option>
                  ) : validReportersForUnit.length === 0 ? (
                    <option value="">
                      Tidak ada penghuni aktif terdaftar di unit ini
                    </option>
                  ) : (
                    <>
                      <option value="">-- Pilih Penghuni Terdaftar --</option>
                      {validReportersForUnit.map((res) => (
                        <option key={res.name} value={res.name}>
                          {res.name}
                          {res.isPrimary ? " (Penghuni Utama)" : " (Anggota)"}
                          {res.contractNumber ? ` — ${res.contractNumber}` : ""}
                        </option>
                      ))}
                    </>
                  )}
                </select>

                {selectedUnit && validReportersForUnit.length === 0 && (
                  <p className="flex items-center gap-1.5 pt-0.5 text-xs font-medium text-[#DC2626]">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    Unit {selectedUnit.unitCode} belum memiliki kontrak/penghuni
                    aktif.
                  </p>
                )}
              </div>
            </div>

            {/* Kategori dari Master Data + Prioritas */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="complaintCategorySelect">
                  Kategori Keluhan
                </Label>
                <select
                  id="complaintCategorySelect"
                  value={selectedCategoryId}
                  onChange={(e) => {
                    setSelectedCategoryId(e.target.value);
                    setCreateModalError(null);
                  }}
                  disabled={isCategoriesLoading}
                  required
                  className="flex h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
                >
                  <option value="">
                    {isCategoriesLoading
                      ? "Memuat kategori..."
                      : "-- Pilih Kategori --"}
                  </option>
                  {activeMasterCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {getMasterCategoryLabel(cat)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="complaintSeveritySelect">
                  Prioritas / Keparahan
                </Label>
                <select
                  id="complaintSeveritySelect"
                  value={severity}
                  onChange={(e) =>
                    setSeverity(e.target.value as ComplaintSeverity)
                  }
                  className="flex h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
                >
                  <option value="LOW">LOW</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="HIGH">HIGH</option>
                  <option value="CRITICAL">CRITICAL</option>
                </select>
              </div>
            </div>

            {/* Tombol 1-Klik bagi Admin jika kategori standar belum lengkap di Master Data */}
            {isAdmin &&
              !isCategoriesLoading &&
              missingStandardCategories.length > 0 && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#475569]">
                  <span>
                    {missingStandardCategories.length} kategori standar belum
                    ada di Master Data.
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleSeedStandardCategories()}
                    disabled={seedingCategories}
                    className="shrink-0 font-semibold text-[#166534] underline hover:text-[#14532D] disabled:opacity-50"
                  >
                    {seedingCategories
                      ? "Menambahkan..."
                      : "+ Lengkapi Kategori"}
                  </button>
                </div>
              )}

            <div className="space-y-1">
              <Label>Deskripsi Keluhan</Label>
              <Textarea
                rows={3}
                placeholder="Jelaskan keluhan secara singkat (misal: ada tikus di kamar mandi, AC bocor, Wi-Fi mati)..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
              />
              {suggestedCategory &&
                suggestedCategory.id !== selectedCategoryId && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-1.5 text-xs text-[#166534]">
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 shrink-0" />
                      Saran kategori:{" "}
                      <strong>
                        {getMasterCategoryLabel(suggestedCategory)}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedCategoryId(suggestedCategory.id)}
                      className="shrink-0 font-semibold underline hover:text-[#14532D]"
                    >
                      Pakai
                    </button>
                  </div>
                )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="complaint-image">
                Bukti Gambar (Opsional, JPG/PNG/WEBP maks. 5 MB)
              </Label>
              <label
                htmlFor="complaint-image"
                className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2.5 text-xs font-medium text-[#475569] hover:border-[#166534] hover:text-[#166534]"
              >
                <Upload className="h-4 w-4" />
                <span>
                  {imageFile ? imageFile.name : "Pilih gambar bukti keluhan"}
                </span>
              </label>
              <input
                id="complaint-image"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
              {imagePreview && (
                <div className="relative mt-2 overflow-hidden rounded-lg border border-[#E2E8F0]">
                  <img
                    src={imagePreview}
                    alt="Pratinjau bukti"
                    className="max-h-40 w-full object-cover"
                  />
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenCreateChange(false)}
                disabled={isSaving}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={
                  isSaving ||
                  !selectedUnit ||
                  !selectedReporterObj ||
                  !selectedMasterCategory
                }
                className="bg-[#166534] text-white hover:bg-[#15803D]"
              >
                {isSaving
                  ? "Menyimpan..."
                  : isAdmin
                    ? "Simpan Keluhan"
                    : "Kirim Pengajuan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Penyelesaian Keluhan */}
      <Dialog
        open={Boolean(resolvingTicket)}
        onOpenChange={handleResolveModalChange}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {isAdmin
                ? `Selesaikan Tiket ${resolvingTicket?.ticketNumber}`
                : `Ajukan Penyelesaian ${resolvingTicket?.ticketNumber}`}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleResolve} className="space-y-3.5">
            {isAdmin && (
              <div className="space-y-1">
                <Label>Catatan Investigasi Internal</Label>
                <Textarea
                  rows={2}
                  value={investigationNotes}
                  onChange={(e) => setInvestigationNotes(e.target.value)}
                />
              </div>
            )}
            <div className="space-y-1">
              <Label>Rangkuman Solusi (Wajib)</Label>
              <Textarea
                rows={2}
                value={resolutionSummary}
                onChange={(e) => setResolutionSummary(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleResolveModalChange(false)}
                disabled={isResolving}
              >
                Batal
              </Button>
              <Button type="submit" disabled={isResolving}>
                {isResolving
                  ? "Memproses..."
                  : isAdmin
                    ? "Tandai RESOLVED"
                    : "Ajukan RESOLVED"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Konfirmasi Hapus Keluhan */}
      <AlertDialog
        open={Boolean(deletingComplaint)}
        onOpenChange={(open) => {
          if (!open && !deleteComplaintMutation.isPending) {
            setDeletingComplaint(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Hapus Permanen Keluhan {deletingComplaint?.ticketNumber}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Tindakan ini tidak dapat dibatalkan. Riwayat keluhan{" "}
              <strong>{deletingComplaint?.ticketNumber}</strong> akan dihapus
              permanen dari database.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteComplaintMutation.isPending}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleteComplaintMutation.isPending}
              onClick={async () => {
                if (!deletingComplaint || deleteComplaintMutation.isPending)
                  return;
                const target = deletingComplaint;
                try {
                  setErrorBanner(null);
                  await deleteComplaintMutation.mutateAsync(target.id);
                  setRequestNotice(
                    `Keluhan ${target.ticketNumber} berhasil dihapus secara permanen.`
                  );
                  setDeletingComplaint(null);
                } catch (err) {
                  setErrorBanner(
                    err instanceof Error
                      ? err.message
                      : "Gagal menghapus keluhan."
                  );
                  setDeletingComplaint(null);
                }
              }}
            >
              {deleteComplaintMutation.isPending
                ? "Menghapus..."
                : "Ya, Hapus Permanen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Modal Pratinjau Foto Penuh */}
      <Dialog
        open={Boolean(previewModalUrl)}
        onOpenChange={(open) => {
          if (!open) setPreviewModalUrl(null);
        }}
      >
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Bukti Foto Keluhan</DialogTitle>
          </DialogHeader>
          {previewModalUrl && (
            <img
              src={previewModalUrl}
              alt="Bukti keluhan"
              className="max-h-[70vh] w-full rounded-lg object-contain"
            />
          )}
        </DialogContent>
      </Dialog>

      <DeleteStaffRequestDialog
        request={deletingRequest}
        isDeleting={isDeletingRequest}
        onOpenChange={(open) => {
          if (!open) setDeletingRequest(null);
        }}
        onConfirm={confirmDeleteRequest}
      />
    </div>
  );
}