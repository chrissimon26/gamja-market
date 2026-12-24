import base64
import hashlib
import hmac
import ipaddress
import re
import secrets
from argon2 import PasswordHasher, exceptions

hasher = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1)
# Fixed dummy hash; generated with the same Argon2id parameters as real hashes.
DUMMY_HASH = hasher.hash("dummy password never used for authentication")
TOKEN_RE = re.compile(r"[A-Za-z0-9_-]{43}\Z")


def hash_password(value: str) -> str:
    return hasher.hash(value)


def verify_password(hashed: str, value: str) -> bool:
    try:
        return hasher.verify(hashed, value)
    except (exceptions.VerifyMismatchError, exceptions.VerificationError, exceptions.InvalidHashError):
        return False


def new_token() -> str:
    return base64.urlsafe_b64encode(secrets.token_bytes(32)).rstrip(b"=").decode("ascii")


def token_hash(token: str | None) -> bytes | None:
    if not token or not TOKEN_RE.fullmatch(token):
        return None
    try:
        decoded = base64.urlsafe_b64decode(token + "=")
        if len(decoded) != 32 or base64.urlsafe_b64encode(decoded).rstrip(b"=").decode("ascii") != token:
            return None
    except ValueError:
        return None
    return hashlib.sha256(token.encode("ascii")).digest()


def ip_key(ip: str, key: bytes) -> bytes:
    normalized = str(ipaddress.ip_address(ip))
    return hmac.digest(key, normalized.encode("ascii"), "sha256")
