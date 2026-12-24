import re

LOCAL = re.compile(r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*\Z")
LABEL = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\Z")


def valid_scalar_string(value):
    return isinstance(value, str) and not any(0xD800 <= ord(c) <= 0xDFFF for c in value)


def normalize_email(value):
    if not valid_scalar_string(value):
        return None
    email = value.strip(" ")
    if not email.isascii() or len(email) > 254 or email.count("@") != 1:
        return None
    local, domain = email.split("@")
    labels = domain.split(".")
    if not 1 <= len(local) <= 64 or not LOCAL.fullmatch(local) or len(labels) < 2 or any(not LABEL.fullmatch(x) for x in labels):
        return None
    return email.lower()


def validate(payload, signup):
    keys = {"email", "password", "password_confirm"} if signup else {"email", "password"}
    if not isinstance(payload, dict):
        return None, {}
    fields = {}
    email = normalize_email(payload.get("email"))
    if email is None:
        fields["email"] = "이메일 형식을 확인해 주세요."
    password = payload.get("password")
    if not valid_scalar_string(password) or not 15 <= len(password) <= 128:
        fields["password"] = "비밀번호는 15자 이상 128자 이하여야 해요."
    if signup:
        confirm = payload.get("password_confirm")
        if not valid_scalar_string(confirm) or not confirm:
            fields["password_confirm"] = "비밀번호를 한 번 더 입력해 주세요."
    if fields or set(payload) != keys:
        return None, fields
    return {"email": email, "password": password, **({"password_confirm": confirm} if signup else {})}, None
