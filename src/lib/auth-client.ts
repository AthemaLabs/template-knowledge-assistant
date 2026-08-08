"use client";

import { createAuthClient } from "better-auth/react";

// Browser-side auth client (sign-in/up/out, session hook). Same-origin, so no
// baseURL needed.
export const authClient = createAuthClient();
