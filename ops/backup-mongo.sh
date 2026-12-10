#!/usr/bin/env bash
# Nightly backup of the Azard Stores database.
#   MONGO_URI        connection string of the database to back up (required)
#   BACKUP_DIR       where backups are written (default ./backups)
#   KEEP_DAYS        how many days of backups to keep (default 14)
# Needs the MongoDB Database Tools (mongodump). Never prints the connection string.
set -euo pipefail

: "${MONGO_URI:?MONGO_URI must be set}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"

command -v mongodump >/dev/null || { echo "mongodump not found. Install the MongoDB Database Tools." >&2; exit 1; }
mkdir -p "$BACKUP_DIR"
umask 077

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
tmp="$BACKUP_DIR/azardstores-$stamp.archive.gz.partial"
final="$BACKUP_DIR/azardstores-$stamp.archive.gz"

mongodump --uri="$MONGO_URI" --archive="$tmp" --gzip --quiet
# An empty or tiny file means the dump failed quietly: refuse to keep it.
size=$(wc -c < "$tmp")
if [ "$size" -lt 1024 ]; then rm -f "$tmp"; echo "Backup too small ($size bytes), discarded." >&2; exit 1; fi
mv "$tmp" "$final"
echo "Backup written: $final ($size bytes)"

# Remove backups older than KEEP_DAYS, but never the one just written.
find "$BACKUP_DIR" -name 'azardstores-*.archive.gz' -mtime +"$KEEP_DAYS" ! -name "$(basename "$final")" -delete
echo "Kept the last $KEEP_DAYS days."
