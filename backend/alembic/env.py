import os
from alembic import context
from sqlalchemy import engine_from_config, pool
from app.core.config import validate_database_url
from app.db.models import metadata
from app.db.database import connection_options

config = context.config
url = validate_database_url(os.environ.get("MIGRATION_DATABASE_URL", ""), os.getenv("APP_ENV", "development") == "production")
target_metadata = metadata

if context.is_offline_mode():
    context.configure(url=url, target_metadata=target_metadata, literal_binds=True, dialect_opts={"paramstyle": "named"})
    with context.begin_transaction():
        context.run_migrations()
else:
    engine = engine_from_config({"sqlalchemy.url": url}, prefix="sqlalchemy.", poolclass=pool.NullPool, connect_args=connection_options(url), hide_parameters=True)
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata, include_schemas=True)
        with context.begin_transaction():
            context.run_migrations()
    engine.dispose()
