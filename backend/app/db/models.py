import uuid
from sqlalchemy import CheckConstraint, Column, DateTime, ForeignKey, Index, Integer, LargeBinary, MetaData, String, Table, Text, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import UUID

metadata = MetaData(schema="market")
users = Table("users", metadata,
    Column("id", UUID(as_uuid=True), primary_key=True, default=uuid.uuid4),
    Column("email", String(254, collation="C"), nullable=False),
    Column("password_hash", Text, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
    UniqueConstraint("email", name="uq_users_email"),
    CheckConstraint("email = lower(btrim(email))", name="ck_users_email_normalized"))
sessions = Table("sessions", metadata,
    Column("token_hash", LargeBinary, primary_key=True),
    Column("user_id", UUID(as_uuid=True), ForeignKey("market.users.id", ondelete="CASCADE"), nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
    Column("expires_at", DateTime(timezone=True), nullable=False),
    CheckConstraint("octet_length(token_hash) = 32", name="ck_sessions_token_hash_length"),
    CheckConstraint("expires_at > created_at", name="ck_sessions_expiry"))
Index("ix_sessions_user_id", sessions.c.user_id)
Index("ix_sessions_expires_at", sessions.c.expires_at)
auth_attempts = Table("auth_attempts", metadata,
    Column("action", Text, primary_key=True), Column("ip_key", LargeBinary, primary_key=True),
    Column("window_start", DateTime(timezone=True), primary_key=True),
    Column("attempts", Integer, nullable=False),
    CheckConstraint("action IN ('signup', 'login')", name="ck_auth_attempts_action"),
    CheckConstraint("attempts > 0", name="ck_auth_attempts_positive"))
Index("ix_auth_attempts_window_start", auth_attempts.c.window_start)
