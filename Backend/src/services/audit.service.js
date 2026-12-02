export async function audit(tx, { userId, grievanceId, action, oldValue = null, newValue = null }) {
  return tx.auditLog.create({
    data: { userId, grievanceId, action, oldValue: oldValue ?? undefined, newValue: newValue ?? undefined }
  });
}
