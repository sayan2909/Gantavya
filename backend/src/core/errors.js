export class AppError extends Error {
  /**
   * @param {number} statusCode
   * @param {string} code
   * @param {string} message
   */
  constructor(statusCode, code, message) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const STATUS_CODES = {
  400: "bad_request",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  405: "method_not_allowed",
  422: "validation_error",
  429: "rate_limited",
  500: "internal_error",
};

/**
 * Format a ZodError into a readable semicolon-separated message.
 * @param {import("zod").ZodError} zodError
 */
export function formatZodError(zodError) {
  return (
    zodError.issues
      .map((issue) => {
        const path = issue.path.length > 0 ? issue.path.join(".") : "body";
        return `${path}: ${issue.message}`;
      })
      .join("; ") || "Invalid request"
  );
}

/**
 * Parse input against a Zod schema, throwing a 422 AppError on validation failure.
 * @template T
 * @param {import("zod").ZodType<T>} schema
 * @param {unknown} input
 * @returns {T}
 */
export function validateOrThrow(schema, input) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(422, "validation_error", formatZodError(parsed.error));
  }
  return parsed.data;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Validate a UUID path/body parameter, throwing 422 on invalid format.
 * @param {string} value
 * @param {string} [fieldName]
 */
export function parseUuidOrThrow(value, fieldName = "id") {
  if (typeof value !== "string" || !UUID_REGEX.test(value.trim())) {
    throw new AppError(422, "validation_error", `${fieldName}: Invalid UUID`);
  }
  return value.trim();
}
