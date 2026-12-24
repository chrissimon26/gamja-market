import os
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.pool import NullPool


# The path is relative to this module, not the process working directory.
SUPABASE_CA = Path(__file__).resolve().parent / "certs" / "prod-ca-2021.crt"


def connection_options(url: str) -> dict:
    options = {"prepare_threshold": None}
    parsed = make_url(url)
    # Do not override an explicit libpq setting or apply the Supabase CA to other databases.
    if (parsed.host and parsed.host.lower().endswith(".pooler.supabase.com")
            and parsed.query.get("sslmode") == "verify-full"
            and "sslrootcert" not in parsed.query
            and "host" not in parsed.query and "hostaddr" not in parsed.query
            and "PGSSLROOTCERT" not in os.environ):
        options["sslrootcert"] = str(SUPABASE_CA)
    return options


def make_engine(url: str):
    return create_engine(url, poolclass=NullPool, connect_args=connection_options(url), hide_parameters=True)
