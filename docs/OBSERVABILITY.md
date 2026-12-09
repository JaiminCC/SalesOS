# Observability

API logs are one JSON object per line with time, level, message, and request id. The logger redacts secret-like field names. The operations endpoint reports Redis ping and the BullMQ wait-list length for the foundation queue. It does not put tenant ids on those values. Backup rows come from `backup_runs`. Authentication failures are security events. This sprint does not add a paid metrics vendor.
