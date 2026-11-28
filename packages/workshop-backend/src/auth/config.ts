// Configuration for sign-in via authentication gatekeepers (an optional, additive login feature).
//
// Authentication is provided by gatekeepers (e.g. "google", "github", "cloudflare") that advertise
// `providesAuth`. A deployment opts specific gatekeepers into the login UI via the AUTH_GATEKEEPERS
// allowlist (comma-separated vendor ids). When set, each listed, auth-capable gatekeeper gets a
// "Continue with ..." button alongside the normal username/password form (unless password auth is
// disabled). All OFF by default.

import { emailEnabled } from "../email.js";
import { createWorkshopLogger } from "../observability";

const logger = createWorkshopLogger("workshop.auth");

/**
 * Parse the AUTH_GATEKEEPERS allowlist into a list of gatekeeper vendor ids (lowercased). These are
 * the gatekeepers permitted to drive sign-in; a vendor must also actually advertise `providesAuth`
 * to be offered. Empty when unset.
 */
export function getAuthGatekeeperAllowlist(env: Cloudflare.Env): string[] {
  const raw = (env as { AUTH_GATEKEEPERS?: string }).AUTH_GATEKEEPERS;
  if (!raw) return [];
  return raw.split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
}

/** Whether the deployment has opted any gatekeeper into sign-in. */
export function hasAuthGatekeepers(env: Cloudflare.Env): boolean {
  return getAuthGatekeeperAllowlist(env).length > 0;
}

/**
 * Parse SIGNUP_ALLOWLIST into lowercased email entries: a JSON array, or the same as a JSON string
 * (a secret binding's form), or a comma-separated string. An empty list turns the allowlist off.
 */
export function getSignupAllowlist(env: Cloudflare.Env): string[] {
  let raw: unknown = env.SIGNUP_ALLOWLIST;
  if (!raw) return [];
  let entries: unknown = raw;
  if (typeof raw === "string") {
    try {
      entries = JSON.parse(raw);
    } catch {
      entries = raw.split(",");
    }
  }
  if (!Array.isArray(entries)) return [];
  return entries
      .filter((entry): entry is string => typeof entry === "string")
      .map(entry => entry.trim().toLowerCase())
      .filter(Boolean);
}

/** Whether the deployment restricts account creation to its email allowlist. */
export function signupAllowlistEnabled(env: Cloudflare.Env): boolean {
  return getSignupAllowlist(env).length > 0;
}

/**
 * Whether `name` may create an account: always without an allowlist, and only when listed with one.
 * First sign-in and OTP registration pass an email; password accounts have no email, so enabling
 * the allowlist closes password signup entirely (see createAccount()).
 */
export function isSignupAllowed(env: Cloudflare.Env, name: string): boolean {
  let allowlist = getSignupAllowlist(env);
  if (allowlist.length === 0) return true;
  return allowlist.includes(name.trim().toLowerCase());
}

/**
 * Whether the account `name` is one of the deployment admins the ADMINS binding lists. An admin is
 * an email: an email account is named by its verified address, and a password account counts
 * through `verifiedEmails`, the addresses it has bound with a code. A bare username in the list
 * names no one, as anyone could register it, except on a local instance (WORKSHOP_ENVIRONMENT
 * "development" or "test"), whose accounts have no inbox to verify. Matching ignores the case of
 * ASCII letters, as Cloudflare Access does for its email rules: the list is typed by hand, while a
 * sign-in names its user by the email as the identity provider spells it.
 */
export function isDeploymentAdmin(
    env: Cloudflare.Env, name: string | undefined, verifiedEmails: readonly string[] = []): boolean {
  let admins: unknown = env.ADMINS;
  if (!name || !admins) return false;

  if (typeof admins === "string") {
    // Admins should be a JSON binding of array type, but `.env` doesn't actually let you
    // specify JSON bindings, so we also support a string that parses as JSON array.
    admins = JSON.parse(admins);
  }

  if (!Array.isArray(admins)) {
    throw new TypeError("ADMINS must be configured as an array of usernames.");
  }

  let local = env.WORKSHOP_ENVIRONMENT === "development" || env.WORKSHOP_ENVIRONMENT === "test";
  let candidates = name.includes("@") || local ? [name, ...verifiedEmails] : [...verifiedEmails];
  let listed = new Set(admins.filter(admin => typeof admin === "string").map(asciiLowerCase));
  return candidates.some(candidate => listed.has(asciiLowerCase(candidate)));
}

/**
 * Whether the user `name` is a super admin: a deployment admin (isDeploymentAdmin()) whom the
 * SUPER_ADMINS binding also lists, in ADMINS's format and matched as ADMINS is. Only a super admin
 * approves a request to read a workspace's content without its owner. Unset or empty, it names no
 * one; a value that is not a list of strings names no one either, and is logged as an error (once
 * per isolate, never the value), so that a misconfigured list fails closed rather than throwing.
 */
export function isSuperAdmin(env: Cloudflare.Env, name: string | undefined): boolean {
  // Only an absent or blank binding is unset: a JSON binding of null, false or 0 is malformed.
  let raw: unknown = env.SUPER_ADMINS;
  if (!isDeploymentAdmin(env, name) || raw === undefined || raw === "") return false;
  let superAdmins = parseUserList(raw);
  if (!superAdmins?.every(entry => typeof entry === "string")) {
    if (!reportedInvalidSuperAdmins) {
      reportedInvalidSuperAdmins = true;
      logger.error("SUPER_ADMINS is not an array of usernames, so there are no super admins",
          { event: "admin.access.config.invalid" });
    }
    return false;
  }
  return listsUser(superAdmins!, name!);
}

let reportedInvalidSuperAdmins = false;

// A list of usernames bound as a JSON array or, since `.env` cannot carry a JSON binding, as a
// string that parses as one. Undefined for anything else.
function parseUserList(raw: unknown): unknown[] | undefined {
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return undefined;
    }
  }
  return Array.isArray(raw) ? raw : undefined;
}

const listsUser = (list: unknown[], name: string) => {
  let lowered = asciiLowerCase(name);
  return list.some(entry => typeof entry === "string" && asciiLowerCase(entry) === lowered);
};

// Only ASCII letters are folded: toLowerCase() also folds some other characters onto ASCII ones,
// such as the Kelvin sign onto "k", which would let a look-alike name match an admin's.
const asciiLowerCase = (text: string) => text.replace(/[A-Z]/g, letter => letter.toLowerCase());

/** Whether email-code sign-in is on: EMAIL_OTP_ENABLED=true and an email channel to send codes. */
export function isEmailOtpEnabled(env: Cloudflare.Env): boolean {
  return env.EMAIL_OTP_ENABLED === "true" && emailEnabled(env);
}

/**
 * Whether username/password login + signup is available. Enabled by default. An installation can
 * set DISABLE_PASSWORD_AUTH=true to sign in only through auth gatekeepers or email codes — but that
 * only takes effect when one of them is available, otherwise we'd lock everyone out, so password
 * auth stays on.
 */
export function isPasswordAuthEnabled(env: Cloudflare.Env): boolean {
  if (env.DISABLE_PASSWORD_AUTH !== "true") return true;
  return !hasAuthGatekeepers(env) && !isEmailOtpEnabled(env);
}

/**
 * Whether new password accounts may be created: wherever password auth is on, beside email codes
 * too, unless an allowlist decides signups by address, which a password account (no email) can't
 * be checked against.
 */
export function isPasswordSignupEnabled(env: Cloudflare.Env): boolean {
  return isPasswordAuthEnabled(env) && !signupAllowlistEnabled(env);
}
