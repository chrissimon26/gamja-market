import { render, screen, within } from "@testing-library/react";
import { AuthProvider } from "@/features/auth/AuthProvider";
import { Header } from "@/components/Header";

/** 헤더와 폼이 같은 AuthProvider를 공유하도록 렌더한다. */
export function renderWithAuth(ui: React.ReactNode) {
  return render(<AuthProvider><Header />{ui}</AuthProvider>);
}

export function accountArea() {
  return within(screen.getByRole("group", { name: "계정" }));
}

export function errorSummary() {
  return within(screen.getByRole("alert"));
}
