package handlers

import (
	"fmt"

	"github.com/jmoiron/sqlx"
)

// nextUniqueCode menghasilkan nomor/kode dokumen berurutan yang dijamin unik
// (tidak berbenturan antara COUNT vs MAX maupun saat ada gap IDENTITY),
// mendukung eksekusi pada *sqlx.DB maupun di dalam transaksi *sqlx.Tx.
func nextUniqueCode(
	ext sqlx.Ext,
	existsQuery string,
	scopeID int64,
	prefix string,
	padWidth int,
	startSeq int64,
) string {
	seq := startSeq
	if seq < 0 {
		seq = 0
	}
	format := fmt.Sprintf("%%s%%0%dd", padWidth)
	for {
		seq++
		candidate := fmt.Sprintf(format, prefix, seq)
		var exists int
		if err := sqlx.Get(ext, &exists, existsQuery, scopeID, candidate); err != nil || exists == 0 {
			return candidate
		}
	}
}
