import pytest
from app.schemas.auth import normalize_email, validate


@pytest.mark.parametrize("email,expected", [
    ("  GamJa+Home@Example.COM ", "gamja+home@example.com"),
    ("gam.ja@example.com", "gam.ja@example.com"),
    ("한글@example.com", None), ("a..b@example.com", None), ("a@-example.com", None),
    ("a@localhost", None), ("\ta@example.com", None), ('"x"@example.com', None),
    ("a" * 65 + "@example.com", None), ("a@" + "x" * 64 + ".com", None),
])
def test_email(email, expected):
    assert normalize_email(email) == expected


@pytest.mark.parametrize("password,valid", [("x"*14, False), ("x"*15, True), ("x"*128, True), ("x"*129, False), ("🥔"*15, True), ("x"*14 + "\ud800", False)])
def test_password_scalar_length(password, valid):
    result, errors = validate({"email": "a@example.com", "password": password}, False)
    assert (errors is None) == valid
