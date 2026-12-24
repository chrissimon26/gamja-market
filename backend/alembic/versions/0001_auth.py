"""Create private authentication schema.

Revision ID: 0001_auth
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0001_auth"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.execute('CREATE SCHEMA market')
    op.execute('REVOKE ALL ON SCHEMA market FROM PUBLIC')
    op.create_table("users",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("email", sa.String(254, collation="C"), nullable=False),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.UniqueConstraint("email", name="uq_users_email"),
        sa.CheckConstraint("email = lower(btrim(email))", name="ck_users_email_normalized"), schema="market")
    op.create_table("sessions",
        sa.Column("token_hash", sa.LargeBinary(), primary_key=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("market.users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("octet_length(token_hash) = 32", name="ck_sessions_token_hash_length"),
        sa.CheckConstraint("expires_at > created_at", name="ck_sessions_expiry"), schema="market")
    op.create_table("auth_attempts",
        sa.Column("action", sa.Text(), primary_key=True), sa.Column("ip_key", sa.LargeBinary(), primary_key=True),
        sa.Column("window_start", sa.DateTime(timezone=True), primary_key=True), sa.Column("attempts", sa.Integer(), nullable=False),
        sa.CheckConstraint("action IN ('signup', 'login')", name="ck_auth_attempts_action"),
        sa.CheckConstraint("attempts > 0", name="ck_auth_attempts_positive"), schema="market")
    op.create_index("ix_sessions_user_id", "sessions", ["user_id"], schema="market")
    op.create_index("ix_sessions_expires_at", "sessions", ["expires_at"], schema="market")
    op.create_index("ix_auth_attempts_window_start", "auth_attempts", ["window_start"], schema="market")
    op.execute('REVOKE ALL ON ALL TABLES IN SCHEMA market FROM PUBLIC')
    # Supabase installations may have non-PUBLIC default grants for API roles.
    op.execute("""DO $$ DECLARE role_name text; BEGIN
        FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
                EXECUTE format('REVOKE ALL ON SCHEMA market FROM %I', role_name);
                EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA market FROM %I', role_name);
            END IF;
        END LOOP;
    END $$""")


def downgrade():
    op.drop_index("ix_auth_attempts_window_start", table_name="auth_attempts", schema="market")
    op.drop_index("ix_sessions_expires_at", table_name="sessions", schema="market")
    op.drop_index("ix_sessions_user_id", table_name="sessions", schema="market")
    op.drop_table("auth_attempts", schema="market")
    op.drop_table("sessions", schema="market")
    op.drop_table("users", schema="market")
    op.execute('DROP SCHEMA market')
