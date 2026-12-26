"""Authentication & User Registration Endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field

from app.db import get_db_conn
from app.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


class RegisterRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=150)
    password: str = Field(min_length=8, max_length=128)
    home_state_code: str | None = None
    organisation: str | None = None


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest) -> dict:
    # Public self-registration is strictly scoped to 'driver' role; elevated roles must be provisioned by admin
    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT user_id FROM users WHERE email = %s", (payload.email.lower(),))
        if cur.fetchone():
            raise HTTPException(status_code=409, detail="Email is already registered.")

        cur.execute("SELECT role_id FROM roles WHERE role_name = 'driver'")
        role_row = cur.fetchone()
        if not role_row:
            raise HTTPException(status_code=500, detail="Default 'driver' role not seeded.")

        pw_hash = hash_password(payload.password)
        cur.execute(
            """
            INSERT INTO users (email, full_name, password_hash, role_id, home_state_code, organisation)
            VALUES (%s, %s, %s, %s, %s, %s)
            RETURNING user_id::text, email, full_name, home_state_code
            """,
            (
                payload.email.lower(),
                payload.full_name.strip(),
                pw_hash,
                role_row["role_id"],
                payload.home_state_code,
                payload.organisation,
            ),
        )
        user = cur.fetchone()
        conn.commit()

    token = create_access_token(
        user_id=user["user_id"],
        email=user["email"],
        role="driver",
        full_name=user["full_name"],
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {**user, "role": "driver"},
    }


@router.post("/login")
def login(payload: LoginRequest) -> dict:
    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT u.user_id::text, u.email, u.full_name, u.password_hash,
                   u.home_state_code, u.is_active, r.role_name AS role
            FROM users u
            JOIN roles r ON r.role_id = u.role_id
            WHERE u.email = %s
            """,
            (payload.email.lower(),),
        )
        user = cur.fetchone()

    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    if not user["is_active"]:
        raise HTTPException(status_code=403, detail="Account is deactivated.")

    token = create_access_token(
        user_id=user["user_id"],
        email=user["email"],
        role=user["role"],
        full_name=user["full_name"],
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "user_id": user["user_id"],
            "email": user["email"],
            "full_name": user["full_name"],
            "role": user["role"],
            "home_state_code": user["home_state_code"],
        },
    }


@router.get("/me")
def me(current_user: dict = Depends(get_current_user)) -> dict:
    return {"user": current_user}
