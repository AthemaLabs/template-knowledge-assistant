# E2E Test: Auth gate (sign up → gated page → sign out)

Validates the auth vertical: a fresh account can be created, signed-in pages open, and signing out re-locks them.

## User Story

As a new user
I want to create an account and reach my spaces
So that my corpus is mine and a signed-out visitor can't see it

## Test Steps

1. Navigate to the `Application URL` + `/spaces`
2. **Verify** the browser is redirected to `/signin` (the gate holds while signed out)
3. Take a screenshot of the sign-in page
4. Click the "Create account" tab
5. Type a name into the Name field, a unique email (e.g. `e2e+<timestamp>@example.com`) into Email, and a password of at least 8 characters into Password
6. Submit the form
7. **Verify** the browser lands on `/spaces`
8. **Verify** the welcome space ("Welcome to …") appears in the list — every new account starts with one
9. Take a screenshot of the signed-in spaces page
10. Navigate to `/settings` and **verify** the profile section shows the email used at sign-up
11. Click "Sign out"
12. Navigate to `/spaces` again and **verify** the redirect to `/signin` returns

## Success Criteria

- Signed-out access to /spaces and /settings redirects to /signin
- Sign-up succeeds and lands on /spaces with the welcome space visible
- After sign-out the gate holds again
- 2 screenshots are taken (sign-in page, signed-in spaces)
