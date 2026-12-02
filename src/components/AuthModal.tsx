import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";

interface AuthModalProps {
  open: boolean;
  initialMode?: "signin" | "signup";
  onClose: () => void;
  onAuthenticated: () => void;
}

export function AuthModal({
  open,
  initialMode = "signin",
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError("");
      setInfo("");
    }
  }, [open, initialMode]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setInfo("");

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Vui lòng nhập đầy đủ email và mật khẩu.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "signin") {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (signInErr) {
          setError(signInErr.message);
          return;
        }
        onAuthenticated();
        onClose();
      } else {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
        });
        if (signUpErr) {
          setError(signUpErr.message);
          return;
        }
        if (data.session) {
          onAuthenticated();
          onClose();
        } else {
          setInfo(
            "Tài khoản đã được tạo. Nếu hệ thống yêu cầu xác nhận email, vui lòng kiểm tra hộp thư rồi đăng nhập lại.",
          );
        }
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể kết nối dịch vụ đăng nhập.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleGitHubOAuth() {
    setError("");
    setInfo("");
    setLoading(true);
    try {
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: "github",
        options: { redirectTo: window.location.origin },
      });
      if (oauthErr) {
        setError(oauthErr.message);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể mở đăng nhập GitHub.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="rb-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="rb-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
      >
        <div className="rb-modal-head">
          <div>
            <span className="rb-tag">RoomBook Auth</span>
            <h2 id="auth-modal-title">
              {mode === "signin" ? "Đăng nhập sinh viên" : "Đăng ký tài khoản mới"}
            </h2>
          </div>
          <button
            type="button"
            className="rb-modal-close"
            aria-label="Đóng hộp thoại đăng nhập"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="rb-auth-tabs" role="tablist" aria-label="Chế độ xác thực">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signin"}
            className={`rb-chip ${mode === "signin" ? "active" : ""}`}
            onClick={() => {
              setMode("signin");
              setError("");
              setInfo("");
            }}
          >
            Đăng nhập
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signup"}
            className={`rb-chip ${mode === "signup" ? "active" : ""}`}
            onClick={() => {
              setMode("signup");
              setError("");
              setInfo("");
            }}
          >
            Đăng ký
          </button>
        </div>

        {error && (
          <div className="rb-error-banner" role="alert">
            {error}
          </div>
        )}
        {info && (
          <div className="rb-notice" role="status">
            <span>{info}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="rb-form">
          <div className="rb-field">
            <label htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="sinhvien@fpt.edu.vn"
              disabled={loading}
              required
            />
          </div>

          <div className="rb-field">
            <label htmlFor="auth-password">Mật khẩu</label>
            <input
              id="auth-password"
              type="password"
              autoComplete={
                mode === "signin" ? "current-password" : "new-password"
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tối thiểu 6 ký tự"
              minLength={6}
              disabled={loading}
              required
            />
          </div>

          <button
            type="submit"
            className="rb-btn rb-btn-navy rb-btn-full"
            disabled={loading}
          >
            {loading
              ? "Đang xử lý..."
              : mode === "signin"
                ? "Đăng nhập"
                : "Tạo tài khoản"}
          </button>
        </form>

        <div className="rb-auth-divider">
          <span>hoặc</span>
        </div>

        <button
          type="button"
          className="rb-btn rb-btn-outline rb-btn-full"
          onClick={handleGitHubOAuth}
          disabled={loading}
        >
          Tiếp tục với GitHub
        </button>
      </div>
    </div>
  );
}
