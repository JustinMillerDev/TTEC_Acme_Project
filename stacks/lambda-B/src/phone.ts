export function normalizePhoneNumber(value: string | undefined): string | null {
  const digits = value?.replace(/\D/g, "") ?? "";

  if (digits.length === 11 && digits.startsWith("1")) {
    return digits.slice(1);
  }

  if (digits.length !== 10) {
    return null;
  }

  return digits;
}