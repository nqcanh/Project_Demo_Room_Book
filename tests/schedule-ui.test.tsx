// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthModal } from "../src/components/AuthModal";

const authMocks = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  signInWithOAuth: vi.fn(),
  getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
}));

vi.mock("../src/lib/supabase", () => ({
  supabase: {
    auth: authMocks,
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AuthModal", () => {
  it("toggles Sign-In / Sign-Up, submits Email+Password, shows error on failure, and triggers GitHub OAuth", async () => {
    authMocks.signInWithPassword.mockResolvedValueOnce({
      data: { session: null },
      error: { message: "Invalid login credentials" },
    });
    authMocks.signUp.mockResolvedValueOnce({
      data: { session: { access_token: "tok" }, user: { id: "u1", email: "a@fpt.edu.vn" } },
      error: null,
    });
    authMocks.signInWithOAuth.mockResolvedValueOnce({ data: {}, error: null });

    const onAuthenticated = vi.fn();
    const onClose = vi.fn();

    render(
      <AuthModal
        open={true}
        initialMode="signin"
        onClose={onClose}
        onAuthenticated={onAuthenticated}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Email/i), {
      target: { value: "a@fpt.edu.vn" },
    });
    fireEvent.change(screen.getByLabelText(/Mật khẩu/i), {
      target: { value: "secret123" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Đăng nhập$/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Invalid login credentials/i);
    });

    // Switch to Sign-Up tab
    fireEvent.click(screen.getByRole("tab", { name: /Đăng ký/i }));
    fireEvent.click(screen.getByRole("button", { name: /Tạo tài khoản/i }));

    await waitFor(() => {
      expect(authMocks.signUp).toHaveBeenCalledWith({
        email: "a@fpt.edu.vn",
        password: "secret123",
      });
      expect(onAuthenticated).toHaveBeenCalled();
    });

    // Trigger GitHub OAuth
    fireEvent.click(screen.getByRole("button", { name: /GitHub/i }));
    await waitFor(() => {
      expect(authMocks.signInWithOAuth).toHaveBeenCalledWith({
        provider: "github",
        options: { redirectTo: window.location.origin },
      });
    });
  });
});
