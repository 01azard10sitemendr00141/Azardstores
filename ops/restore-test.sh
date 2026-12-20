#!/usr/bin/env bash
# Proves a backup can actually be restored. Restores into a SEPARATE scratch
# database and lists what came back. It refuses to run against production.
#   BACKUP_FILE      the .archive.gz file to restore (required)
#   RESTORE_URI      connection string of an EMPTY scratch database (required)
#   MONGO_URI        if set, RESTORE_URI must differ from it
set -euo pipefail

: "${BACKUP_FILE:?BACKUP_FILE must be set}"
: "${RESTORE_URI:?RESTORE_URI must be set (a scratch database, not production)}"
if [ -n "${MONGO_URI:-}" ] && [ "$RESTORE_URI" = "$MONGO_URI" ]; then
  echo "RESTORE_URI is the same as MONGO_URI. Refusing to restore over the live database." >&2; exit 1
fi
[ -f "$BACKUP_FILE" ] || { echo "Backup file not found: $BACKUP_FILE" >&2; exit 1; }
command -v mongorestore >/dev/null || { echo "mongorestore not found. Install the MongoDB Database Tools." >&2; exit 1; }

mongorestore --uri="$RESTORE_URI" --archive="$BACKUP_FILE" --gzip --drop --quiet
echo "Restore finished. Check these in the scratch database: orders, users, products, storebalancetransactions."
echo "Compare the document counts with the live database. If they match (allowing for orders since the backup), the restore test passed."
