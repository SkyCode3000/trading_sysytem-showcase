use super::*;

pub(super) fn notification_from_record(
    record: crate::repositories::notification_repo::NotificationRecord,
) -> UserNotification {
    UserNotification {
        id: record.id.to_string(),
        category: record.category,
        severity: record.severity,
        title: record.title,
        message: record.message,
        source_kind: record.source_kind,
        source_id: record.source_id,
        payload: record.payload,
        read_at: record.read_at.map(|value| value.timestamp_millis()),
        created_at: record.created_at.timestamp_millis(),
    }
}
