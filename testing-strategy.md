# Prescripto — Stage 5 Testing Strategy and Comprehensive Test Plan

**Repository snapshot:** local worktree, 29 December 2026
**Scope:** testing audit and phased implementation status. A focused backend unit/integration suite is now in place; frontend, rate-limit and E2E suites remain later phases.

---

## 0. Executive summary

### Current state

| Area | What is present in this repository | What is not present |
|---|---|---|
| Backend | Node.js built-in test runner, Supertest, `mongodb-memory-server`, isolated test helpers, 2 unit suites and 3 integration suites (29 test cases) | Broader doctor/admin workflows, provider-boundary tests, rate-limit suite, and CI workflow |
| Patient frontend | Vite + React + Axios; lint/build scripts | No Vitest/Jest, DOM test environment, React Testing Library, MSW, or test script |
| Admin/Doctor frontend | Vite + React + Axios; lint/build scripts | No Vitest/Jest, DOM test environment, React Testing Library, MSW, or test script |
| End-to-end | Three runnable applications and Docker Compose for local MongoDB | No Playwright/Cypress suite or E2E configuration |
| Repository root | Root `package-lock.json`, `docker-compose.yml`, `render.yaml` | No root `package.json` to orchestrate all test commands |

The backend now has focused auth, appointment, and server-policy coverage. The complete backend test run currently executes its unit and integration suites; neither frontend currently defines a test command.

### Recommended stack

| Application/layer | Recommendation | Why |
|---|---|---|
| Backend unit + API integration | Keep `node:test` + `node:assert/strict` + existing Supertest | Already configured, native to Node, no second backend runner needed |
| Backend database integration | Use `mongodb-memory-server` as a dev dependency | Exercises actual MongoDB/Mongoose behaviour without touching the developer database |
| Patient UI | Add Vitest + jsdom + React Testing Library + `user-event` + MSW | Fits the existing Vite/React app and tests user-visible behaviour |
| Admin/Doctor UI | Same frontend stack in the admin app | Keeps both Vite applications consistent |
| Full browser workflows | Add Playwright in a later phase | Covers patient/admin/doctor journeys across real browser, frontend, API and database |

Do not add Jest, Cypress, and Vitest together. They overlap. Do not add Redis for tests: the accepted v1 limiter uses the in-memory `express-rate-limit` store.

Deferred dependency additions:

```bash
# Patient frontend. Keep Vitest and @vitest/coverage-v8 on the same release line.
npm --prefix frontend install --save-dev vitest jsdom @testing-library/react @testing-library/dom @testing-library/user-event @testing-library/jest-dom msw @vitest/coverage-v8

# Admin/Doctor frontend.
npm --prefix admin install --save-dev vitest jsdom @testing-library/react @testing-library/dom @testing-library/user-event @testing-library/jest-dom msw @vitest/coverage-v8
```

The backend test dependency is already installed. Do not install the frontend packages until those test setups are ready to be implemented. If coverage is not needed initially, omit `@vitest/coverage-v8` and its script.

### Important design constraints

- Make the Express app importable without connecting MongoDB/Cloudinary or calling `listen()`.
- Keep test MongoDB isolated from `.env` and the Docker Compose `mongo_data` volume.
- Test the implemented rate-limit policy; do not treat the proposed email/HMAC login sub-limit as implemented.
- Verify the deployed proxy chain before trusting forwarded IP headers.
- Treat the payment ownership test as a security check, not as a test that should accept insecure current behaviour.

---

# PART A — Software testing fundamentals

## 1. What software testing is

Software testing is the disciplined process of executing software under controlled conditions and checking whether its observed behaviour matches an expected result.

A test answers a concrete question, for example:

- Does `normalizeSlot('7_1_2027', '10:30 am')` produce the expected slot key?
- Does `GET /api/user/get-profile` reject a request with no valid user cookie?
- Does a patient booking another patient's appointment get rejected?
- Does the React page show a useful message when the API returns HTTP 429?

Testing does **not** mathematically prove that a program has no bugs. It gives repeatable evidence for the behaviours and conditions we chose to check.

### Why developers write tests

1. **Catch defects earlier.** A small unit test can reveal a date-parsing bug before a user tries to book an appointment.
2. **Protect existing behaviour.** When a feature changes, regression tests check that unrelated features still behave correctly.
3. **Make refactoring safer.** Tests let developers change internal code while preserving externally visible behaviour.
4. **Document expected behaviour.** A good test communicates what the application is supposed to do.
5. **Support team collaboration.** A pull request can be checked automatically rather than relying only on the author's manual testing.

### What exactly is tested?

A test normally has four parts:

- **Input / setup:** the starting conditions, such as a logged-in patient and a seeded doctor.
- **Action:** the operation under test, such as sending a POST request.
- **Observation:** the result, such as HTTP status, JSON body, cookie, database update, or rendered message.
- **Assertion:** a comparison between that observation and an expected result.

We should test both *code units* and *application behaviour*. For example, testing that a controller calls `findById()` is an implementation-level check. Testing that a patient cannot view another patient's appointment is a behaviour-level check and usually gives stronger long-term protection.

### Core vocabulary

| Term | Meaning | Prescripto example |
|---|---|---|
| Test case | One specific scenario with setup, action and expected outcome | A request without `user_session` receives 401 |
| Test suite | A related group of test cases | All authentication middleware tests |
| Assertion | A statement that fails when actual output differs from expected output | `assert.equal(response.status, 401)` |
| Expected result | The behaviour the test requires | No appointment is created for invalid input |
| Fixture | Reusable setup or test data | A seeded patient, doctor and appointment |
| Test data | Values used in a test | Email, slot date, JWT, appointment ID |
| Mock/stub | A controlled replacement for a dependency | A fake payment gateway response |
| Regression test | A test that protects behaviour after future changes | A booking cancellation ownership test |

### Manual vs automated testing

**Manual testing** means a person operates the application and inspects the result. For example, start all three local apps, log in as a patient, choose a doctor, book a slot and inspect the appointment page.

**Automated testing** means code performs the setup, action and assertions. The same booking rules can be checked repeatedly without manually using the browser.

Manual testing is valuable for exploratory work, visual review and usability. Automated testing is valuable for repeatability, regression protection and CI. Professional teams use both.

### Arrange → Act → Assert (AAA)

AAA is a simple structure for writing readable tests:

1. **Arrange:** prepare inputs and dependencies.
2. **Act:** execute the behaviour.
3. **Assert:** verify the outcome.

Example using the backend's built-in Node test runner:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSlot } from '../services/appointments.js';

test('normalizes a valid 30-minute appointment slot', () => {
  // Arrange
  const date = '7_1_2027';
  const time = '10:30 am';

  // Act
  const result = normalizeSlot(date, time);

  // Assert
  assert.deepEqual(result, {
    date: '7_1_2027',
    time: '10:30',
    key: '2027-01-07T10:30',
  });
});
```

A test is reliable when it is deterministic, isolated, repeatable, specific about its expected result and does not depend on a real external service or another test having run first.

### Regression testing

Suppose we add rate limiting to `POST /api/user/login`. A regression test should still verify that a normal patient login works under the threshold. Otherwise, a limiter could accidentally block every login and the rate-limit test might still pass because it only checks 429 behaviour.

Regression is not a separate execution technology. A unit, API, component or E2E test can all be regression tests when they protect existing behaviour.

## 2. Types and levels of testing

These labels overlap. Some describe *how much of the system is involved* (unit/integration/E2E); others describe *what is being tested* (API/component/security/performance).

### Unit testing

A unit test checks one function or a small isolated unit of logic.

Prescripto examples:

- `normalizeSlot()` accepts valid dates and returns a normalized key.
- `createToken()` signs a token with the configured expiry.
- `authenticatedKey()` produces the correct identity namespace for a verified patient, doctor or admin.

Unit tests should be fast and cover meaningful branches: success, invalid input, boundary values and thrown errors.

**Mock dependencies when they are outside the unit's responsibility.** If testing a pure slot-normalization function, no database or mock is needed. If testing a function that calls Cloudinary, replace the network-facing Cloudinary boundary with a controlled fake.

Do not mock everything. If the purpose is to verify that MongoDB enforces a unique active appointment slot, mocking Mongoose removes the exact behaviour we need to test.

### Integration testing

An integration test checks that multiple real parts work together.

Examples:

- Express router → authentication middleware → controller → Mongoose model.
- A booking request that creates an Appointment document in an isolated MongoDB instance.
- An authenticated request that is counted by the correct rate-limit middleware.

Integration tests are slower than pure unit tests but catch wiring, serialization, middleware-order and database-query errors that unit tests may miss.

### End-to-end (E2E) testing

An E2E test exercises a complete user journey through the browser and application stack.

Example patient journey:

1. Open the patient website.
2. Register or log in.
3. Open a doctor profile.
4. Select an available date and slot.
5. Book the appointment.
6. Open My Appointments and verify the booking appears.
7. Cancel the appointment and verify the updated state.

A real browser test should not mock every backend request; otherwise it does not prove that the frontend, API and database work together. External payment and image-hosting providers can still be stubbed or run in a dedicated sandbox.

### Component testing

A component test renders a React component in a DOM-like test environment and checks its public behaviour.

Examples:

- `Login.jsx` renders the expected fields.
- A submit action sends the correct request.
- A validation or API error becomes visible to the user.
- `MyAppointments.jsx` displays loading, empty, success and failure states.

Prefer queries based on labels, accessible roles and visible text. Avoid asserting internal React state variable names or exact implementation details.

### API testing

API testing checks an HTTP boundary: method, path, headers, cookies, body, status, response shape and side effects.

For Express, Supertest can send requests to an Express app without requiring a fixed TCP port. This fits the proposed `createApp()` seam. See the [Supertest usage documentation](https://github.com/forwardemail/supertest).

### Other testing approaches

| Approach | What it checks | When it is useful in Prescripto |
|---|---|---|
| Smoke | A few critical checks that show the system starts and its key paths respond | After deployment: basic root response, login, doctor list; add readiness checks if a dedicated endpoint is implemented |
| Sanity | A narrow check of a specific change | After changing the patient login form, test login and session restoration |
| Contract | Whether a consumer and provider agree on request/response shape | Patient Axios client expects the backend's 429 JSON and exposed `Retry-After` header |
| Performance/load | Latency, throughput and behaviour under sustained or burst traffic | Before claiming the selected 300/120 request quotas are appropriate |
| Security | Authentication, authorization, ownership, input handling, abuse resistance | Cross-patient appointment access, invalid JWTs, upload order and rate-limit identity |
| Acceptance | Whether a feature satisfies user/business requirements | Patient can book an available doctor slot and later view it |

### Testing pyramid

A healthy application usually has:

- **Many unit tests:** fast, focused checks of functions and business rules.
- **A smaller number of integration/API tests:** check routes, middleware, database and external boundaries.
- **A small number of E2E tests:** protect the most valuable complete journeys.

This is not a strict quota. It is a cost model: browser tests are slower, more brittle and require more infrastructure, so they should not replace fast focused tests.

Component tests sit between unit and integration testing depending on what they render and whether they make network requests. API tests are usually integration tests when they run through the real Express stack.

## 3. Tools and what each does

A testing setup has several jobs:

| Tool category | Responsibility | Example |
|---|---|---|
| Test runner | Finds and executes test files; reports results | `node:test`, Vitest, Playwright Test |
| Assertion library | Compares actual and expected values | `node:assert/strict`, Vitest `expect()` |
| Test environment | Supplies the runtime APIs tests need | Node, jsdom, real browser |
| Mocking library | Replaces or observes dependencies | `node:test` mocks, Vitest `vi`, MSW request handlers |
| HTTP test client | Sends HTTP requests to the app | Supertest |
| Database test environment | Provides isolated persistence | `mongodb-memory-server` |

### Backend tools

| Tool | Role | Recommendation |
|---|---|---|
| Jest | Test runner, assertions, mocks, coverage | Not needed for this backend; it already has `node:test` and is ESM-based |
| Vitest | Vite-powered test runner, primarily a fit for the frontends | Use for the two Vite apps, not as a second backend runner |
| Node built-in test runner | Native Node test runner (`node:test`) | Keep it for backend |
| Supertest | Sends real HTTP requests to an Express app and checks responses | Already installed; keep it |
| mongodb-memory-server | Starts a real `mongod` process for isolated integration tests | Add when testing MongoDB behaviour |
| Mocking / dependency injection | Controls outbound integrations and hard-to-reproduce failures | Use at Cloudinary/Razorpay boundaries, not as a substitute for DB integration |

The Node test runner supplies `describe`, `it`/`test`, hooks and assertions via `node:assert/strict`. Its official API is documented at [Node.js test runner](https://nodejs.org/api/test.html). The test runner is stable in modern Node releases; use the installed Node version consistently in development and CI.

### Jest vs Vitest for the Vite applications

Both can test React. Vitest is the simpler fit here because both frontends already use Vite. It can reuse the Vite ecosystem and uses a Jest-like `describe`/`it`/`expect` style.

**Current compatibility check:** the current Vitest 5 getting-started guide requires Vite at least 6.4 and Node at least 22.12. The uploaded apps use Vite `^7.1.7`, so the Vite requirement is satisfied by their declared version; the repository does not declare a Node `engines` constraint, so verify `node -v` and pin a compatible Node release for the team/CI. [Vitest requirements](https://vitest.dev/guide/). [Vite requirements](https://vite.dev/guide/).

### Frontend tools

- **React Testing Library (RTL):** renders components and encourages tests based on what users can see and do.
- **`@testing-library/user-event`:** simulates realistic interactions such as typing and clicking, rather than dispatching only one low-level event. [user-event documentation](https://testing-library.com/docs/user-event/intro/).
- **jsdom:** supplies a DOM-like environment for component tests; it is not a complete browser.
- **MSW (Mock Service Worker):** intercepts HTTP requests at the network boundary so the application continues using its real Axios client. MSW supports Axios and Node test environments. [MSW documentation](https://mswjs.io/docs/).

### E2E tools

Playwright Test provides a runner, assertions, fixtures, browser automation and parallel execution, and supports Chromium, Firefox and WebKit. Start with Chromium to keep initial CI costs low; add more browsers when there is a reason. [Playwright introduction](https://playwright.dev/docs/intro).

Cypress is also capable, but adding it alongside Playwright is unnecessary for this project. Choose one E2E framework.

## 4. How automated tests execute

The lifecycle is:

1. The test runner reads its configuration and discovers files matching its rules.
2. It initializes the runtime: Node for backend, jsdom for React components, or a real browser for E2E.
3. Module-level imports and test setup are evaluated.
4. Setup hooks prepare shared prerequisites, such as a temporary MongoDB instance.
5. Each test arranges its own data and controlled dependencies.
6. The test performs the action: function call, HTTP request, click, typing, etc.
7. Assertions compare actual results with expected results.
8. Per-test cleanup runs, followed by suite-level teardown.
9. The runner reports passed, failed and skipped tests, durations and sometimes coverage.

### Core test syntax

Backend Node example:

```js
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

describe('example suite', () => {
  before(() => {
    // Once before this suite: start a temporary dependency if needed.
  });

  beforeEach(() => {
    // Before each test: reset data that must not leak.
  });

  it('checks a result', () => {
    assert.equal(2 + 2, 4);
  });

  afterEach(() => {
    // Per-test cleanup.
  });

  after(() => {
    // Once after the suite: close connections and stop temporary services.
  });
});
```

Node's built-in runner uses `before` and `after` as suite-level hooks. Vitest/Jest also commonly expose the names `beforeAll` and `afterAll`; use the names supported by the selected runner rather than copying syntax across frameworks.

- `describe()` groups related tests.
- `it()` and `test()` define an individual test; they are aliases in common runners.
- `expect()` is the assertion style in Vitest/Jest; Node's native example uses `assert`.
- `beforeEach()` and `afterEach()` run around each test.
- `before()`/`after()` in Node, or `beforeAll()`/`afterAll()` in Vitest, run around a suite.

### Async tests

Always `await` the promise whose result matters. Otherwise, the test can finish before the operation completes.

```js
it('rejects an invalid asynchronous operation', async () => {
  await assert.rejects(
    () => operationThatShouldReject(),
    /expected error text/
  );
});
```

For synchronous errors, Node uses `assert.throws()`. For HTTP errors, assert the actual HTTP status and response body rather than expecting a JavaScript exception:

```js
const response = await request(app)
  .get('/api/user/get-profile');

assert.equal(response.status, 401);
assert.equal(response.body.success, false);
```

### Fake timers

Fake timers replace the real clock so tests can check cooldowns or window expiration without waiting 60 seconds or 15 minutes. Use them carefully: restore real timers after each test, and do not fake the clock in tests whose database or HTTP clients depend on real timing.

### Test isolation and execution order

Do not rely on test order. A test must arrange its own starting state and clean up its own state. Runners may execute files or tests concurrently; shared database rows, global mocks, rate-limit counters and environment variables can otherwise cause flaky failures.

### Parallel execution

Parallelism makes suites faster but exposes shared-state assumptions. Start with independent tests. For suites sharing one in-memory Mongo instance or rate-limit singleton, explicitly manage concurrency or isolate the resource. Do not make parallel tests race over one shared seeded account or one rate-limit key.

### Coverage

Coverage reports which lines, branches, functions or statements were executed. It does **not** prove those paths were asserted meaningfully. A test can execute a line and still fail to check its output.

Use coverage to spot untouched logic, not as the objective. Focus on important branches: authentication rejection, owner mismatch, invalid slots, rate-limit threshold and provider failures. Node's native coverage flag is experimental in current Node documentation; treat its output as a diagnostic, not a strict release gate. Frontend Vitest can use its matching coverage provider when configured.

### What happens when a test fails?

The runner marks the test as failed and prints the assertion location plus expected and actual values or the thrown error/stack. Start debugging with:

1. The first failing assertion (later failures may be consequences).
2. The test's Arrange data.
3. The exact request/function call.
4. Actual status/body/DB result.
5. Whether another test leaked state or a mock/timer was not restored.

Do not fix a test by weakening the assertion until it passes. Decide whether the expected behaviour or the implementation is wrong.

## 5. Testing Express + MongoDB applications

### Pure utilities

Use unit tests for functions such as `normalizeSlot()`, token generation, cookie option validation and any future deterministic rate-limit key helper. Do not connect MongoDB for a pure function.

### Controllers and middleware

There are two useful paths:

- Unit-test a controller with controlled model/provider dependencies when the controller has complex branching that is hard to reach through a route.
- Prefer an integration/API test through Express when the behaviour depends on middleware order, cookies, route wiring, Mongoose query ownership or response serialization.

For auth middleware, test missing, invalid, expired and valid cookies. Also test the role-specific cookie and claims: patient `user_session`, doctor `doctor_session`, admin `admin_session` with `role: 'admin'`.

### Real DB vs mocked Mongoose

| Strategy | What it proves | Use it for |
|---|---|---|
| Mock Mongoose/model methods | The unit responds correctly to controlled query results/errors | Narrow controller branching, mapping, provider-independent logic |
| In-memory MongoDB | Actual schema casting, indexes, query behaviour and database constraints | Appointment ownership, unique slots, persistence and route integration |
| Dedicated local test DB | Integration with a separately managed Mongo deployment | Optional later CI/staging integration; must be isolated and disposable |

For Prescripto, `mongodb-memory-server` is the best first choice for automated backend integration. It runs an actual MongoDB binary rather than pretending to be MongoDB. It downloads the required binary on first use, so pin a full MongoDB release version and cache it in CI. [mongodb-memory-server binary configuration](https://typegoose.github.io/mongodb-memory-server/docs/guides/binary-downloads/).

### Strict database safety rules

- Never use `MONGODB_URI` from the developer's normal `.env` for tests.
- Do not point tests at Docker Compose's normal `mongo_data` volume on port 27017.
- Start a dedicated ephemeral test database and assert its URI/database name before writes.
- Set test-only secrets such as `JWT_SECRET` in test setup; do not read production credentials.
- Seed unique users/doctors/appointments per test or suite.
- Clear test collections between tests with `deleteMany()` while preserving indexes; avoid dropping the database when tests depend on pre-created indexes.
- Close Mongoose and stop the memory server in teardown.
- Make a failure to establish the isolated DB stop the test suite; never silently fall back to the regular connection string.

`appointmentModel` has `autoIndex: false`. The `prepareAppointmentStorage()` helper migrates legacy slot values and explicitly creates indexes, but the current server bootstrap does not invoke it. Integration setup should call it on the empty isolated test DB before booking tests. The active-slot uniqueness behaviour must be tested against MongoDB, not a mocked model.

### External services

- **Cloudinary:** do not upload real files in automated tests. Test the configured/unconfigured branch and mock the upload boundary for success/failure cases.
- **Razorpay:** do not call the live provider. Test missing-credential responses and mock order creation/fetching for provider success, failure and malformed responses.
- **Multer:** tests can use a small fixture image. Verify middleware rejects before disk write; clean any upload directory created by successful test cases.

A thin provider adapter or injected provider dependency is a useful test seam. Keep it narrow; do not build a generic plugin system just for tests.

## 6. Testing React applications

### Component test flow

1. Render the component in jsdom.
2. Supply required context/router providers using a reusable render helper.
3. Find visible elements by role, label or text.
4. Perform actions using `userEvent`.
5. Let the component make its normal Axios request.
6. Intercept that request with MSW and return controlled success/error data.
7. Assert what the user sees and, where relevant, what request was made.

Example:

```jsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import Login from '../pages/Login.jsx';

it('shows a login error returned by the API', async () => {
  const user = userEvent.setup();
  render(<Login />);

  await user.type(screen.getByLabelText(/email/i), 'patient@example.test');
  await user.type(screen.getByLabelText(/password/i), 'wrong-password');
  await user.click(screen.getByRole('button', { name: /login/i }));

  expect(await screen.findByText(/invalid credentials/i)).toBeInTheDocument();
});
```

The exact accessible labels and wording must be checked against the current UI when implementing this test; the snippet illustrates the pattern, not a claim that the current `Login.jsx` exposes these exact labels/messages.

### Mock Axios directly or use MSW?

For most component tests, prefer MSW. It intercepts the HTTP request at the network boundary and leaves the real Axios instance, interceptors, credentials and request formatting in use. Directly mocking `axios.post` can be appropriate for a very narrow unit test but bypasses much of the actual HTTP-client behaviour.

### Test UI states

For important pages, cover:

- Initial/loading state.
- Successful data rendering.
- Empty state.
- Validation error.
- API/network failure.
- 401/session expiry where applicable.
- 429 rate-limit response.

For 429 specifically, test that the shared interceptor displays one useful notification, that a page does not display a duplicate local notification, and that the UI does not automatically repeat booking/payment POST requests. The current design says `Retry-After` is exposed to browser code, but it does **not** implement a cooldown timer or automatic retry. Do not write tests that expect either behaviour until product behaviour is designed and implemented.

## 7. How to design good test cases

For each important behaviour, think through:

1. Happy path.
2. Missing required input.
3. Malformed or invalid input.
4. Boundary values.
5. Unauthenticated caller.
6. Authenticated caller with wrong role.
7. Authenticated caller who does not own the resource.
8. Dependency failure.
9. Repeated or concurrent requests.
10. Regression side effects.

### Avoid common test mistakes

- **Brittle tests:** avoid depending on CSS class names, incidental DOM nesting or exact internal function call counts when the contract is the visible result.
- **Over-mocking:** do not mock the DB in a test whose purpose is to verify DB constraints.
- **Implementation coupling:** assert a patient cannot access another patient's appointment, not that a particular helper was called.
- **Duplicated setup:** create small fixtures/helpers, but do not hide all meaningful setup behind opaque factories.
- **False-positive assertions:** verify status, response body and persistent side effects; checking only `response.status` is often insufficient.
- **Test interdependence:** do not require one test to create an account for the next test.
- **Flakiness:** control the clock, random values, network and shared counters where needed.
- **Coverage chasing:** a smaller number of meaningful assertions is better than many empty tests written only to raise a percentage.

## 8. Professional testing workflow

For each feature:

1. Define the expected behaviour and negative/security cases.
2. Add or update the smallest useful tests before or alongside implementation.
3. Run the focused test file while developing.
4. Run the full tests for the affected application.
5. Run lint and production build for affected frontends.
6. Review every failure; do not skip unexplained failures.
7. Commit tests with the feature or in a clearly scoped test commit.
8. Open a PR; CI runs the same reproducible commands.
9. Require CI checks to pass before merging.

The repository contains no tracked `.github/workflows` CI workflow. GitHub Actions is therefore a **future addition**, not an existing check. A first CI workflow should install the three app dependencies, run backend tests, frontend tests, admin tests, and frontend/admin lint/build. Add E2E as a separate job after it is stable.

---

# PART B — Prescripto source audit and plan

## 9. Actual repository structure and current infrastructure

### Applications

- `backend/`: Express 5, Mongoose 8, JWT cookies, Multer, Cloudinary, Razorpay, `express-rate-limit`.
- `frontend/`: patient React 19 + Vite 7 application.
- `admin/`: combined admin/doctor React 19 + Vite 7 application.
- Root: Docker Compose, Render deployment config and package lock; no root `package.json`.

### Existing scripts and relevant dependencies

**Backend** (`backend/package.json`):

- Script: `test: node --test`
- Dev dependency: `supertest`
- Runtime dependencies include Express, Mongoose, JWT, Multer, `express-rate-limit`, Cloudinary, Razorpay, Redis client, etc.
- `redis` being installed does not mean a Redis rate-limit store is configured. The rate limiter design and source use the in-memory store.

**Patient frontend** (`frontend/package.json`):

- Scripts: `dev`, `build`, `lint`, `preview`
- Runtime: React, React DOM, React Router, Axios, React Toastify
- Vite 7 and React plugin
- No test runner or React test libraries declared.

**Admin frontend** (`admin/package.json`):

- Scripts: `dev`, `build`, `lint`, `preview`
- Runtime: React, React DOM, React Router, Axios, React Toastify
- Vite 7 and React plugin
- No test runner or React test libraries declared.

### Existing test files and CI

No backend/frontend/admin test or spec files were found. The `frontend/src/components/SpecialityMenu.jsx` filename is a false match for a simple `*spec*` text search; it is a component, not a test.

The backend has tests under `backend/tests/helpers`, `backend/tests/unit`, and `backend/tests/integration`. The test app mounts the actual routers without importing `server.js`, which would connect services and start listening. Frontend and admin still have no test scripts. No GitHub Actions workflow was found in `.github/workflows`.

### Development database configuration

Root `docker-compose.yml` starts `mongo:8.0`, exposes it locally on `127.0.0.1:27017`, and persists data in `mongo_data`. This is a development service. Automated tests must use an isolated ephemeral test database and must never point at that volume.

## 10. Source architecture inventory

### Backend source files inspected

| Area | Actual paths | Test focus |
|---|---|---|
| Bootstrap / middleware assembly | `backend/server.js` | CORS, global limiter order, parser order, route mounting, and basic root response; introduce app factory seam |
| Mongo / Cloudinary configuration | `backend/config/mongodb.js`, `backend/config/cloudinary.js` | Configuration failure and startup behaviour; no real cloud access in tests |
| Patient auth/profile/appointments/payments | `backend/controllers/userController.js` | Registration, login, profile, booking, cancellation, payment and verification |
| Doctor operations | `backend/controllers/doctorController.js` | Login, doctor list, appointments, completion/cancellation, dashboard and profile |
| Admin operations | `backend/controllers/adminController.js` | Admin auth, doctor creation, doctor listing, appointment management and dashboard |
| Auth middleware | `backend/middlewares/authUser.js`, `authDoctor.js`, `auth.admin.js` | Correct cookie, JWT validity, role claim and `req.auth` identity |
| Upload / rate limit | `backend/middlewares/multer.js`, `rateLimiters.js` | File processing boundary, middleware order, quota, headers and key generation |
| Data models | `backend/models/userModel.js`, `doctorModel.js`, `appointmentModel.js` | Required fields, uniqueness, indexes, persistence and references |
| Business services | `backend/services/appointments.js`, `doctorDirectory.js` | Slot normalization, migration/index prep, cancellation ownership and public doctor availability |
| Token/cookie utilities | `backend/utils/createToken.js`, `authCookie.js` | Token expiry, cookie flags and clear-cookie symmetry |
| Routes | `backend/routes/userRoute.js`, `doctorRoute.js`, `adminRoute.js` | Endpoint/middleware matrix below |

### Patient UI source files inspected

`frontend/src/main.jsx`, `App.jsx`, `api/api.js`, `context/AppContext.jsx`, pages `Login.jsx`, `MyProfile.jsx`, `Doctors.jsx`, `Appointment.jsx`, `MyAppointments.jsx`, `Home.jsx`, `About.jsx`, `Contact.jsx`, and components `Navbar.jsx`, `Header.jsx`, `TopDoctors.jsx`, `RelatedDoctors.jsx`, `SpecialityMenu.jsx`, `Banner.jsx`, `Footer.jsx`.

High-value tests target the context, API client and important page journeys. Static presentational components do not all need separate test files.

### Admin/Doctor UI source files inspected

`admin/src/main.jsx`, `App.jsx`, contexts `AdminContext.jsx`, `DoctorContext.jsx`, `AppContext.jsx`, `pages/Login.jsx`, admin pages `AddDoctor.jsx`, `AllAppointments.jsx`, `Dashboard.jsx`, `DoctorsList.jsx`, doctor pages `DoctorAppointments.jsx`, `DoctorDashboard.jsx`, `DoctorProfile.jsx`, components `Navbar.jsx`, `Sidebar.jsx`.

Test both roles because the frontend shares an application shell but backend authorization differs by role.

## 11. Rate-limiting design: authoritative behaviour to test

The design document is a **non-binding design reference** and says runtime behaviour is determined by `backend/middlewares/rateLimiters.js` and route wiring. The source and document agree on these implemented defaults:

| Limiter | Current application | Limit/window | Key |
|---|---|---:|---|
| Global API | All `/api` requests | 300 / 60 seconds | Express `req.ip` |
| Auth | Patient register/login, doctor login, admin login | 20 / 15 minutes | Express `req.ip` |
| Authenticated API | Protected patient, doctor and admin routes | 120 / 60 seconds | Patient `req.auth.userId`; doctor `req.auth.docId`; admin IP with `admin:` namespace |
| Upload | Patient profile image and admin add-doctor image paths | 5 / 10 minutes | Same verified patient/doctor identity logic; admin IP namespace |

Additional runtime facts:

- Algorithm: fixed window.
- Store: process-local in-memory store.
- Headers: standard rate-limit headers enabled; legacy `X-RateLimit-*` headers disabled.
- 429 body: `{ success: false, code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' }`.
- `Retry-After` is exposed by CORS along with `RateLimit` and `RateLimit-Policy`.
- Auth middleware assigns verified identity to `req.auth`; do not trust `req.body.userId`.
- Admin identity is keyed by IP because the application has one configured admin identity, not an admin user document.
- The global limiter and auth limiter both apply to auth endpoints. The global, authenticated and upload limiters apply to upload requests.
- Current auth attempts are IP-only. The HMAC email/account sub-limit (10 per 15 minutes) is **proposed, not implemented**.
- There is no Redis rate-limit store configured. Counters reset on process restart and are not shared across app instances.
- Proxy trust is not configured in `server.js`; deployment `req.ip` semantics still need verification.
- The patient and admin/doctor Axios clients show one toast for 429 responses. The design does not include automatic retries or a cooldown-disable UI.

Do not add policy tests for individual booking/payment routes, sliding windows, Redis, automatic retry or account/email sub-limits in v1. Those are explicitly outside the accepted design.

## 12. Endpoint-wise backend test matrix

“Access” is the route-level access indicated by middleware. Logout endpoints are public in route wiring, although they clear cookies. The global `/api` limiter applies to all API routes unless noted.

| Endpoint | Method | Access | Test scenarios | Test layer | Priority |
|---|---|---|---|---|---|
| `/api/user/register` | POST | Public + auth IP limiter | Valid registration; missing fields; invalid email; password below 8; duplicate email; hashed password; cookie issued; 20/15m IP quota | API integration + limiter | P1 |
| `/api/user/login` | POST | Public + auth IP limiter | Valid/invalid credentials; missing fields; cookie; logout compatibility; auth IP quota | API integration | P1 |
| `/api/user/logout` | POST | Public | Clears `user_session` with matching cookie options; idempotent/no-token case | API integration | P2 |
| `/api/user/get-profile` | GET | Patient cookie | Missing/invalid/expired JWT; valid patient; response omits password; identity from JWT not request body | API integration | P1 |
| `/api/user/update-profile` | POST | Patient + authenticated + upload limit + Multer | Required profile fields; invalid address JSON; no image; upload success mocked; 5/10m upload quota; limiter rejects before Multer | API + upload integration | P1 |
| `/api/user/book-appointment` | POST | Patient + authenticated limit | Valid slot; invalid date/time; unsupported interval; doctor unavailable; missing patient/doctor; active duplicate slot; concurrency; no body-supplied owner | API + DB integration | P1 |
| `/api/user/appointments` | GET | Patient + authenticated limit | Lists only logged-in patient's appointments; empty list; cannot query another user's data | API + DB integration | P1 |
| `/api/user/cancel-appointment` | POST | Patient + authenticated limit | Own active booking; another patient's booking; nonexistent ID; completed booking; repeated cancellation/idempotency | API + DB integration | P1 |
| `/api/user/payment-razorpay` | POST | Patient + authenticated limit | Missing provider config; order creation success/failure; amount/currency; appointment missing/cancelled; cross-patient ownership | API integration + gateway mock | P1 security |
| `/api/user/verify-razorpay` | POST | Patient + authenticated limit | Missing provider config; missing order ID; paid/unpaid/failed order; receipt mapping; duplicate verification; cross-patient ownership | API integration + gateway mock | P1 security |
| `/api/doctor/list` | GET | Public | List response shape; no password field; booked-slot calendar; empty doctor collection | API + DB integration | P2 |
| `/api/doctor/login` | POST | Public + auth IP limiter | Valid/invalid credentials; doctor cookie; no admin cookie; auth IP quota | API integration | P1 |
| `/api/doctor/logout` | POST | Public | Clears doctor cookie with matching options | API integration | P2 |
| `/api/doctor/session` | GET | Doctor cookie + authenticated limit | Missing/invalid/expired/wrong-role cookie; valid doctor | API integration | P1 |
| `/api/doctor/appointments` | GET | Doctor + authenticated limit | Lists only current doctor's appointments; empty result | API + DB integration | P1 |
| `/api/doctor/complete-appointment` | POST | Doctor + authenticated limit | Completes own active appointment; cannot complete another doctor's; cancelled/missing appointment conflict | API + DB integration | P1 |
| `/api/doctor/cancel-appointment` | POST | Doctor + authenticated limit | Cancels own appointment; cannot cancel another doctor's; repeated cancel semantics | API + DB integration | P1 |
| `/api/doctor/dashboard` | GET | Doctor + authenticated limit | Counts/earnings/latest appointments scoped to doctor; empty dashboard | API + DB integration | P2 |
| `/api/doctor/profile` | GET | Doctor + authenticated limit | Correct doctor profile; password omitted; identity not supplied by client | API + DB integration | P1 |
| `/api/doctor/update-profile` | POST | Doctor + authenticated limit | Allowed fields update; invalid values; cannot update another doctor by body ID | API + DB integration | P2 |
| `/api/admin/test` | GET | Public | Router is mounted and responds; global limiter still applies | API smoke | P3 |
| `/api/admin/add-doctor` | POST | Admin cookie + authenticated + upload limit + Multer | Missing/invalid admin auth; required fields; email/password validation; image required; mock Cloudinary; duplicate email; limit before Multer | API + upload integration | P1 |
| `/api/admin/login` | POST | Public + auth IP limiter | Correct/incorrect configured credentials; admin role claim; cookie; auth IP quota | API integration | P1 |
| `/api/admin/logout` | POST | Public | Clears admin cookie | API integration | P2 |
| `/api/admin/session` | GET | Admin cookie + authenticated limit | Valid admin; invalid token; patient/doctor cookie cannot grant admin role | API integration | P1 |
| `/api/admin/all-doctors` | POST | Admin + authenticated limit | Returns doctors without password; empty list; method/body contract | API + DB integration | P2 |
| `/api/admin/change-availability` | POST | Admin + authenticated limit | Existing doctor updated; invalid/missing ID; cannot call anonymously | API + DB integration | P2 |
| `/api/admin/appointments` | GET | Admin + authenticated limit | Returns all appointments; empty state; no password fields in nested data | API + DB integration | P2 |
| `/api/admin/cancel-appointment` | POST | Admin + authenticated limit | Admin cancellation of active booking; missing/completed/already cancelled cases | API + DB integration | P1 |
| `/api/admin/dashboard` | GET | Admin + authenticated limit | Totals/latest appointments; empty data; counts reflect seeded records | API + DB integration | P2 |
| `/` | GET | Public health string | Returns `API WORKING`; does not prove Mongo/Cloudinary readiness | Smoke | P3 |

**Important status-code note:** some existing controllers return `{ success: false }` with HTTP 200 for validation or business errors. Tests must first record the actual contract and separately flag inconsistent API semantics for future improvement. Do not assume every failure is 400/404/409 merely because that would be cleaner REST design.

## 13. Feature-wise test inventory

### Backend

| Feature/source | Main test coverage | Preferred layer |
|---|---|---|
| `server.js` and future `app.js` | CORS allowed/blocked origin; credential and exposed headers; OPTIONS/preflight; global `/api` limiter placement; health response; no side effect on app import | API integration |
| `authUser.js`, `authDoctor.js`, `auth.admin.js` | Missing, malformed, invalid signature, expired token; correct cookie; wrong role; `req.auth` shape; body ID spoofing ignored | Unit + API integration |
| `createToken.js` and `authCookie.js` | JWT subject/payload, expiry, cookie HttpOnly/SameSite/Secure/Path, matching clear-cookie attributes, invalid SameSite config | Unit |
| `userController.js` | Register/login/profile update/list/book/cancel/payment/verify validation, ownership and provider outcomes | API integration; narrow unit for branching |
| `doctorController.js` | Login, doctor list, own appointments, completion/cancel, dashboard, profile update | API + DB integration |
| `adminController.js` | Configured admin login, add doctor, list doctors, availability, cancel appointment, dashboard | API + DB integration |
| `appointments.js` | Date/time parsing, invalid calendar dates, 12-hour conversion, UTC key, cancellation owner filter/idempotency, index preparation | Unit + Mongo integration |
| `doctorDirectory.js` | Public profile projection excludes password; booked slot mapping; date cutoff behaviour | Mongo integration |
| Mongoose models | Required fields, unique email, appointment references, partial unique active slot index | Mongo integration |
| Multer | Valid fixture accepted; rejected auth/rate-limit request never writes file; cleanup; filename collision/size/type concerns documented | API integration |
| Cloudinary/Razorpay | Missing credentials; mocked success/error; no real network or live secret | Adapter/controller integration |
| `rateLimiters.js` | Thresholds, window boundaries, response body/headers, identity keys, isolated buckets, concurrent requests, memory limitations | Unit + API integration |

### Patient frontend

| Feature/source | Main test coverage | Priority |
|---|---|---|
| `main.jsx`, `App.jsx` | App renders, router paths, context/provider setup | P3 |
| `api/api.js` | `withCredentials`, 429 toast, fallback message, deduplication, 401 session-expired event | P1 |
| `context/AppContext.jsx` | Doctor list/profile loading, initial loading/error state, session expiry clears user state, 429 no duplicate toast | P1 |
| `pages/Login.jsx` | Login/register mode, form validation, success state, invalid credentials, server/network/429 errors | P1 |
| `pages/Doctors.jsx` | Doctor list, speciality filtering, empty/loading/error states | P2 |
| `pages/Appointment.jsx` | Doctor/date/slot selection, unavailable/invalid selection, login redirect, successful booking, API errors | P1 |
| `pages/MyAppointments.jsx` | Appointment list, empty state, cancellation, Razorpay open/success/failure/verification, no automatic POST retry on 429 | P1 |
| `pages/MyProfile.jsx` | Profile hydration, edit/save, multipart image upload, validation and API failure | P2 |
| Home/About/Contact and visual components | Smoke/render checks only where behaviour is non-trivial | P3 |

### Admin/Doctor frontend

| Feature/source | Main test coverage | Priority |
|---|---|---|
| `main.jsx` / `App.jsx` | Context wiring, role-aware navigation, 401 session expiry, global 429 notification | P1 |
| `pages/Login.jsx` | Admin vs doctor login choice, correct endpoint, role-specific successful state, invalid credentials | P1 |
| `AdminContext.jsx` | Session check, doctors, availability, appointments, dashboard, cancel action and API failures | P1/P2 |
| `DoctorContext.jsx` | Session check, own appointments, completion/cancellation, dashboard/profile/update, API failures | P1/P2 |
| `pages/admin/AddDoctor.jsx` | Required fields, image required, FormData fields, success/failure and 429 | P1 |
| `pages/admin/AllAppointments.jsx` | Rows, empty/loading/error, cancel and refresh | P2 |
| `pages/admin/DoctorsList.jsx` | Doctor list, availability toggles, empty/error | P2 |
| `pages/admin/Dashboard.jsx` | Dashboard metrics render from context | P2 |
| `pages/doctor/DoctorAppointments.jsx` | Own appointment list, complete/cancel interactions and states | P1 |
| `pages/doctor/DoctorProfile.jsx` | Profile display/edit/update and API errors | P2 |
| `pages/doctor/DoctorDashboard.jsx` | Doctor-specific metrics | P2 |
| `Navbar.jsx`, `Sidebar.jsx` | Role-aware navigation and logout interactions | P2 |

No separate test is required for every static icon, image or trivial wrapper. Prefer tests around user-visible flows and role-specific actions.

## 14. Rate limiter test plan

### Middleware and policy cases

| Test ID | Scenario | Setup | Action | Expected result |
|---|---|---|---|---|
| RL-01 | Under global limit | Fresh source IP key | Send fewer than 300 API requests in 60 seconds | Requests pass to the route; no 429 |
| RL-02 | Global threshold | Fresh source IP key | Send 300 requests, then the 301st | First 300 are not blocked by this limiter; 301st is 429 |
| RL-03 | Global IP isolation | Two distinct test IPs | Exhaust quota for IP A; request from IP B | B has its own global bucket |
| RL-04 | Auth limiter threshold | Fresh IP key | Send 20 auth attempts in 15 minutes, then the 21st | 21st is 429 |
| RL-05 | Auth endpoints share auth policy | Same IP | Mix patient register/login, doctor login and admin login requests | One shared IP quota applies because the routes use the same auth limiter instance |
| RL-06 | Auth IP isolation | Two controlled IPs | Exhaust auth quota for A; send request from B | B is not blocked by A's auth bucket |
| RL-07 | Patient authenticated identity | Valid patient cookie/JWT | Send requests as patient A to protected API | Key namespace is `user:<verified id>`; 121st within 60s is 429 |
| RL-08 | Different patient IDs, same IP | Two valid patients sharing one test IP | Exhaust A's authenticated quota; send as B | B has a separate authenticated identity bucket |
| RL-09 | Same patient, different IP | Same verified patient ID, two test IPs | Call protected endpoint from both IPs | Patient bucket follows verified user ID, not client-provided IP |
| RL-10 | Doctor namespace | Valid doctor identity | Call protected doctor endpoint | Key namespace is `doctor:<verified docId>` and is separate from `user:` |
| RL-11 | Admin key | Valid admin JWT with role `admin` | Call protected admin endpoints from two IPs | Key includes `admin:` plus the IP key; different IPs get separate buckets |
| RL-12 | Body ID spoofing | Valid patient A cookie; body contains B's ID | Send protected request | Limiter identity remains patient A; body cannot choose the bucket |
| RL-13 | Invalid/expired authentication | No cookie, malformed token, expired token | Call protected endpoint | 401 occurs before authenticated limiter/controller; no authenticated bucket is consumed |
| RL-14 | Upload threshold | Valid patient/admin identity, fresh upload key | Send 5 uploads within 10 minutes then a sixth | Sixth is rejected with 429 before Multer/controller |
| RL-15 | Upload auth ordering | No auth cookie | POST multipart request to upload endpoint | 401; no file written and no controller invocation |
| RL-16 | Upload limiter ordering | Valid identity but upload key exhausted | POST multipart request | 429; no disk write and no Cloudinary invocation |
| RL-17 | Response contract | Any limiter key over threshold | Send next request | HTTP 429; exact `success:false`, `code:RATE_LIMITED`, message shape |
| RL-18 | Rate-limit headers | Request through limiter, including over-limit request | Inspect response headers | Standard `RateLimit`/`RateLimit-Policy` behaviour and `Retry-After` on rejection; no legacy `X-RateLimit-*` headers |
| RL-19 | CORS exposes Retry-After | Allowed frontend Origin | Trigger 429 and inspect CORS response | `Access-Control-Expose-Headers` contains `Retry-After` |
| RL-20 | Fixed-window expiry | Fake clock or controlled window | Cross the 60s/15m/10m boundary | Counter expires/reset according to fixed-window policy |
| RL-21 | Concurrent requests at boundary | Fresh identity and deterministic parallel batch | Send multiple requests concurrently around quota boundary | Exactly the number allowed by the configured limit is accepted; excess requests are 429 in one process |
| RL-22 | Restart semantics | Consume a key, then restart a fresh process | Repeat request after restart | In-memory counter is reset; no persistence is expected |
| RL-23 | Multi-instance limitation | Two independent app processes | Consume quota on process A, then request through B | Counters are independent; this documents the current limitation, not a shared-quota guarantee |
| RL-24 | Store failure policy | No external store exists in v1 | N/A | Do not add a Redis outage test until a shared store exists and fail-open/closed policy is specified |
| RL-25 | Account/email sub-limit | Proposed HMAC email limiter only | N/A | Do not assert account bucket behaviour: not implemented in current v1 |

**Threshold test mechanics:** use the actual configured middleware values, reset the relevant limiter key between cases, and keep requests for different test cases isolated. Do not change production limits to tiny numbers merely to make tests convenient. If threshold testing becomes cumbersome, introduce a limiter factory/config seam while preserving the production defaults and add unit tests for the factory options.

**Proxy/IP caution:** the production server currently does not configure Express `trust proxy`. Test IP separation using an explicit test-only app proxy configuration or a controlled request IP. Do not treat arbitrary `X-Forwarded-For` values as trusted production client IPs. Verify the actual Render/deployment proxy chain and configure the exact trusted hop count before relying on IP-based abuse protection.

### Frontend 429 cases

| Test ID | Scenario | Setup | Action | Expected result |
|---|---|---|---|---|
| FE-RL-01 | Patient API 429 | MSW returns 429 with backend JSON | Trigger API action | One readable toast with server message |
| FE-RL-02 | Patient fallback 429 | MSW returns 429 without message | Trigger API action | Fallback rate-limit message appears |
| FE-RL-03 | Duplicate toast prevention | Page handler and global interceptor both see same 429 | Trigger page action | Only one notification is shown |
| FE-RL-04 | Admin/Doctor API 429 | MSW returns 429 | Trigger admin/doctor action | Shared Axios interceptor shows one notification |
| FE-RL-05 | No retry of mutation | Booking/payment endpoint returns 429 | Trigger action once | No automatic second POST is made |
| FE-RL-06 | Retry header visibility | Simulate CORS response exposing `Retry-After` | Inspect browser-facing response path | Header is readable; no cooldown UI is expected until implemented |

## 15. Detailed core test-case specifications

The following cases are the first implementation targets. They intentionally specify externally observable behaviour rather than internal method call sequences.

### Authentication and authorization

| Test ID | Scenario | Setup | Action | Expected result |
|---|---|---|---|---|
| AUTH-01 | Patient registers | Empty test DB; valid registration body | POST `/api/user/register` | Success response; user persisted; stored password is a hash; user cookie is HttpOnly |
| AUTH-02 | Registration rejects invalid data | Missing/invalid email or password under 8 chars | POST register | Failure response; no user created; assert actual current status/body contract |
| AUTH-03 | Duplicate patient | Seed same email | POST register again | No second user; duplicate error response observed |
| AUTH-04 | Patient login success | Seed user with bcrypt password | POST login | Valid user cookie; no password in response |
| AUTH-05 | Patient bad/expired cookie | Missing, malformed, bad signature, expired token | GET protected profile | 401; controller not reached |
| AUTH-06 | Doctor cannot use patient authority | Doctor cookie or wrong token sent to patient route | GET patient profile | 401 |
| AUTH-07 | Patient cannot use admin authority | Patient JWT in admin cookie slot or patient cookie only | GET admin session | 401 |
| AUTH-08 | Admin role is verified | Token without `role: admin` | GET admin session | 401 |
| AUTH-09 | Identity is server-derived | Valid patient A cookie; body says user B | Request protected data | Data and limiter identity remain scoped to A |
| AUTH-10 | Password omitted | Seed patient/doctor with hashed password | Read profile/list endpoint | Password field absent from JSON |

### Appointment business logic

| Test ID | Scenario | Setup | Action | Expected result |
|---|---|---|---|---|
| BOOK-01 | Valid slot normalization | Valid `d_m_yyyy` and time | Call `normalizeSlot()` | Normalized date, `HH:mm` time and UTC key |
| BOOK-02 | Invalid calendar date | `31_2_2027` | Call `normalizeSlot()` | Returns `null`; no invalid date is stored |
| BOOK-03 | Invalid time | Invalid hour/minute or malformed value | Call `normalizeSlot()` | Returns `null` |
| BOOK-04 | Valid booking | Seed patient + available doctor + unused slot | POST book appointment | Appointment exists with authenticated patient ID and doctor ID |
| BOOK-05 | Unsupported interval | Valid-looking slot not on permitted `:00`/`:30` interval | POST booking | Rejected; no appointment created |
| BOOK-06 | Doctor unavailable | Seed unavailable doctor | POST booking | Conflict/business failure; no appointment |
| BOOK-07 | Duplicate active slot | Seed/submit active booking for same doctor/time | Submit same slot again | Unique active-slot constraint prevents duplicate; route returns conflict behaviour |
| BOOK-08 | Concurrent slot booking | Two requests target same active doctor/time concurrently | Promise-all booking calls | At most one active booking persists; loser receives conflict |
| BOOK-09 | Patient list isolation | Seed appointments for A and B | Login as A and GET appointments | Only A's appointments are returned |
| BOOK-10 | Cross-patient cancellation | A owns appointment; B authenticated | B POST cancel with A's ID | B cannot cancel A's booking; database remains unchanged |
| BOOK-11 | Completed booking cannot be cancelled | Seed completed appointment | Cancel | Conflict/failure; record remains completed and not cancelled |
| BOOK-12 | Repeated cancel | Cancel same owned appointment twice | Repeat cancel | Behaviour matches current idempotent service contract; no other patient's slot is affected |

### Payment and upload security

| Test ID | Scenario | Setup | Action | Expected result |
|---|---|---|---|---|
| PAY-01 | Missing Razorpay configuration | Test config has no live credentials | POST create payment | 503; no outbound provider request |
| PAY-02 | Create order success | Seed owned appointment; mocked provider | POST create payment | Expected amount in smallest currency unit and configured currency sent to gateway; returned order response handled |
| PAY-03 | Cross-patient create payment | Appointment belongs to patient A; request by B | POST create payment with A's appointment ID | Should be denied; **current controller appears not to enforce ownership and may fail this test** |
| PAY-04 | Payment verification paid | Mock provider returns paid order with matching receipt | POST verify | Appointment payment state updated only for authenticated owner |
| PAY-05 | Cross-patient verification | A's receipt/order; B authenticated | POST verify | Should be denied; **current controller appears not to check owner on the update path** |
| UP-01 | Unauthenticated upload | No valid user/admin cookie | POST multipart upload | 401 before Multer; no file on disk |
| UP-02 | Upload quota reached | Authenticated identity has consumed five upload slots | Sixth multipart request | 429 before Multer and controller |
| UP-03 | Cloudinary not configured | No upload credentials | Valid authorized upload | 503; no unexpected outbound call |
| UP-04 | Mocked Cloudinary success | Valid fixture and mock provider | Upload profile image/add doctor image | Controller persists expected image URL; temporary file cleaned |

## 16. Proposed test tree and exact file responsibilities

This is a **proposed tree**, not an existing directory structure. It keeps backend tests on Node's runner, places frontend test helpers near each Vite app, and delays E2E setup until API/component layers are useful.

```text
Prescripto/
├── docs/
│   └── testing-strategy.md                 # this plan
│
├── backend/
│   ├── app.js                               # NEW: exports Express app/createApp; no DB connect/listen
│   ├── server.js                            # MODIFY: startup/bootstrap only
│   ├── package.json                         # MODIFY: test scripts + mongodb-memory-server
│   ├── services/
│   │   ├── imageStorage.js                  # OPTIONAL NEW: Cloudinary adapter seam
│   │   └── paymentGateway.js                # OPTIONAL NEW: Razorpay adapter seam
│   └── tests/
│       ├── helpers/
│       │   ├── database.js                  # Start/stop isolated Mongo; indexes; hard safety guard
│       │   ├── fixtures.js                   # Seed patient, doctor, appointment
│       │   ├── auth.js                       # Generate valid test JWT cookies for each role
│       │   ├── app.js                        # Build test app without listening
│       │   └── cleanup.js                    # Clear test files/counters/mocks
│       ├── unit/
│       │   ├── appointments.service.test.js # normalizeSlot and cancellation service branches
│       │   ├── auth-cookie-token.test.js     # JWT expiry and cookie attributes
│       │   ├── auth-middleware.test.js       # user/doctor/admin cookie verification and req.auth
│       │   └── rate-limiters.test.js         # identity key and limiter config/response behaviour
│       └── integration/
│           ├── server-policy.test.js        # test-app root response, CORS, protected route
│           ├── user-routes.test.js           # patient auth/profile/booking/cancel/payment
│           ├── doctor-routes.test.js         # doctor auth/appointments/profile/dashboard
│           ├── admin-routes.test.js           # admin auth/doctor CRUD-like operations/dashboard
│           ├── uploads.test.js               # Multer ordering, files, upload limiter
│           └── rate-limiting.test.js          # quota boundary, identity buckets, headers, reset
│
├── frontend/
│   ├── package.json                         # MODIFY: Vitest/RTL/jsdom/MSW scripts + dev deps
│   └── src/
│       ├── test/
│       │   ├── setup.js                     # jest-dom, MSW lifecycle, cleanup
│       │   ├── test-utils.jsx               # render wrapper with router/context providers
│       │   ├── server.js                    # MSW setupServer instance
│       │   └── handlers.js                  # default API handlers for patient flows
│       ├── api/api.test.js                  # credentials, 401 event, 429 notification
│       ├── context/AppContext.test.jsx      # initial load, profile, session expiry
│       └── pages/
│           ├── Login.test.jsx                # registration/login flow
│           ├── Appointment.test.jsx          # doctor slot selection and booking
│           ├── MyAppointments.test.jsx       # listing, cancellation, payment outcomes
│           ├── MyProfile.test.jsx            # profile update and image upload
│           └── Doctors.test.jsx              # list/filter/loading/empty behaviour
│
├── admin/
│   ├── package.json                         # MODIFY: Vitest/RTL/jsdom/MSW scripts + dev deps
│   └── src/
│       ├── test/
│       │   ├── setup.js                     # jest-dom, MSW lifecycle, cleanup
│       │   ├── test-utils.jsx               # render wrapper with router/context providers
│       │   ├── server.js                    # MSW setupServer instance
│       │   └── handlers.js                  # default admin/doctor API handlers
│       ├── pages/
│       │   ├── Login.test.jsx                # admin vs doctor login selection
│       │   ├── admin/
│       │   │   ├── AddDoctor.test.jsx        # FormData, required image, create doctor
│       │   │   ├── AllAppointments.test.jsx  # list, cancel, empty/error
│       │   │   ├── DoctorsList.test.jsx      # list and availability toggle
│       │   │   └── Dashboard.test.jsx        # admin metrics
│       │   └── doctor/
│       │       ├── DoctorAppointments.test.jsx # own bookings, complete/cancel
│       │       ├── DoctorProfile.test.jsx      # profile update
│       │       └── DoctorDashboard.test.jsx   # doctor metrics
│       └── context/
│           ├── AdminContext.test.jsx         # admin state/actions
│           └── DoctorContext.test.jsx        # doctor state/actions
│
└── e2e/                                      # LATER: add after API/component layers
    ├── package.json                          # NEW: @playwright/test
    ├── playwright.config.js                  # browser + webServer configuration
    ├── fixtures/
    │   └── test-accounts.js                   # non-production accounts/data contract
    └── tests/
        ├── patient-booking.spec.js            # login → book → list → cancel
        ├── patient-payment.spec.js            # mocked/sandbox payment workflow
        └── admin-doctor-workflows.spec.js     # admin add doctor; doctor manage appointment
```

### File-by-file setup notes

| Proposed file/change | Responsibility | Dependencies / notes |
|---|---|---|
| `backend/app.js` | Export an app builder or Express app without `connectDB()`, `connectCloudinary()` or `listen()` | Imports routers and middleware; allows Supertest to exercise the app |
| `backend/server.js` | Load env, connect DB/Cloudinary, then listen | Preserve deployment behaviour; no tests should import it just to obtain `app` |
| `backend/tests/helpers/database.js` | Create ephemeral MongoDB, connect Mongoose, verify isolated URI/name, call `prepareAppointmentStorage()`, disconnect/stop | `mongodb-memory-server`, Mongoose; never fallback to `.env` URI |
| `fixtures.js` | Create unique patient/doctor/appointment records | bcrypt for hashed test passwords; IDs remain per test |
| `auth.js` | Generate signed test tokens/cookies matching actual cookie names and claims | Set test-only `JWT_SECRET`; no production token values |
| `app.js` test helper | Import the app builder and expose it to Supertest | Do not open a real port |
| Backend unit suites | Pure utilities, auth middleware and rate-limit identity behaviour | `node:test`, `node:assert/strict` |
| Backend integration suites | Real HTTP route + middleware + Mongoose behaviour | Supertest + isolated Mongo; mock only external providers |
| `frontend/src/test/*` | DOM setup, providers, MSW and reusable render | Vitest, RTL, user-event, jest-dom, MSW, jsdom |
| Patient feature suites | UI behaviour for core patient journeys and error states | MSW returns API responses; real Axios instance remains active |
| Admin test helpers/suites | Same pattern for admin/doctor portal | Keep admin and doctor authorization scenarios distinct |
| `e2e/*` | Critical journeys with a browser against running test environment | Playwright; add only after test data and app startup are deterministic |
| `docs/testing-strategy.md` | Maintained strategy, matrix and execution notes | No runtime dependency |

**Keep source additions minimal.** `backend/app.js` is the important structural seam. The optional `imageStorage.js`/`paymentGateway.js` adapters should be added only if controller tests cannot otherwise control the provider boundary cleanly. Do not add a large dependency-injection framework.

## 17. Test data and fixture strategy

### Backend fixtures

Create small factories for:

- A patient with unique email and bcrypt password.
- A doctor with unique email, speciality, availability and fee.
- An appointment owned by a patient and doctor, with a normalized slot key.
- A signed cookie/token for the specific role.

Factories should return the created document and its identifiers. They should not silently create related records that a test does not need.

### Data cleanup

- Use `deleteMany()` on relevant collections before/after a suite or test.
- Preserve indexes between cases; initialize indexes explicitly once.
- Use new email addresses or generated test IDs for unique-key tests.
- Clean temporary upload files.
- Reset rate-limit keys/counters between threshold tests.
- Restore mocks, environment variables and fake timers in teardown.

### Avoid interdependence

The booking test must create its own patient and doctor. It must not assume that a previous registration test left a particular user in the database. Likewise, a doctor dashboard test creates its own appointments and does not rely on the booking test.

## 18. Test execution guide

The backend commands below are implemented for the current test tree. Frontend commands remain proposed until their runner and suites are added.

### Backend

| Purpose | Command |
|---|---|
| All backend tests | `npm --prefix backend test` |
| Unit tests | `npm --prefix backend run test:unit` |
| Integration tests | `npm --prefix backend run test:integration` |
| One test file | `cd backend && node --test tests/unit/appointment-slots.test.js` |
| Watch mode | `npm --prefix backend run test:watch` |

Current scripts in `backend/package.json`:

```json
{
  "scripts": {
    "test": "node --test",
    "test:unit": "node --test tests/unit/*.test.js",
    "test:integration": "node --test tests/integration/*.test.js",
    "test:watch": "node --test --watch"
  }
}
```

Coverage is intentionally not a required script at this stage; Node's native coverage option is experimental and the focused behaviour tests are the current priority. For a targeted file, use `cd backend && node --test <path>`.

### Patient frontend

Suggested scripts:

```json
{
  "scripts": {
    "test": "vitest",
    "test:run": "vitest run",
    "test:coverage": "vitest run --coverage"
  }
}
```

Commands:

```bash
npm --prefix frontend test
npm --prefix frontend run test:run
npm --prefix frontend run test:run -- src/pages/Login.test.jsx
npm --prefix frontend run test:coverage
```

`npm test` runs Vitest in watch/development mode by default; `vitest run` performs a one-shot CI-style run. Coverage requires adding the matching `@vitest/coverage-v8` package.

### Admin/Doctor frontend

Suggested scripts are the same:

```bash
npm --prefix admin test
npm --prefix admin run test:run
npm --prefix admin run test:run -- src/pages/Login.test.jsx
npm --prefix admin run test:coverage
```

### Whole local regression run

There is no root `package.json`, so run each app explicitly:

```bash
npm --prefix backend test && \
npm --prefix frontend run test:run && \
npm --prefix admin run test:run
```

Then run current frontend quality checks:

```bash
npm --prefix frontend run lint && npm --prefix frontend run build && \
npm --prefix admin run lint && npm --prefix admin run build
```

The backend manifest does not currently define a lint or build script.

### Database and external services

- `mongodb-memory-server` starts its own isolated `mongod`; do not start the usual Docker Compose database for these integration tests.
- Pin a full MongoDB binary version compatible with the application's MongoDB 8 development baseline and cache it in CI.
- Cloudinary and Razorpay calls are mocked at the adapter boundary; no live credentials are loaded.
- Set `NODE_ENV=test`, a test-only JWT secret and any required test config before importing test modules.
- If the isolated Mongo process cannot start, fail the test run visibly. Never fall back to the developer database.

### E2E later

After Playwright is added in `e2e/` and test servers/data seeding exist:

```bash
npm --prefix e2e install
npm --prefix e2e exec playwright install chromium
npm --prefix e2e exec playwright test
npm --prefix e2e exec playwright test tests/patient-booking.spec.js
npm --prefix e2e exec playwright show-report
```

Do not add these commands to the current workflow until the E2E package and configuration exist.

## 19. Recommended implementation order

### Phase 0 — Make the backend testable

1. Extract Express middleware/routers into `backend/app.js` with no connect/listen side effects.
2. Keep `server.js` as the deployment startup file.
3. Create a test-only environment and isolated database helper.
4. Add the first smoke API test through Supertest.

**Done when:** importing the app in a test does not start a server, open Cloudinary or connect to the normal database.

**Current status:** the isolated database and Supertest helpers are implemented. The integration harness mounts the real routers without importing `server.js`; a separate production `app.js` seam has not been added, so production startup itself is not covered by an import-safety test.

### Phase 1 — Core backend security and business logic

1. Auth cookie/JWT utility tests.
2. Patient/doctor/admin authentication middleware tests.
3. Ownership tests for patient and doctor resources.
4. Appointment slot normalization and DB uniqueness tests.
5. Payment ownership tests (fix any exposed vulnerability before marking them green).

**Done when:** positive and negative authentication, authorization and core appointment invariants are covered.

**Current status:** auth-cookie/JWT behavior, role-specific middleware, registration/login/session routes, slot normalization and uniqueness under concurrent booking, patient/doctor appointment ownership, cancellation invariants, and owner-scoped payment operations have tests. Full Razorpay provider success/failure mocking and broader doctor/admin workflows remain later work.

### Phase 2 — Rate limiter tests

1. Test each limiter's configuration and response shape.
2. Test IP and authenticated identity buckets.
3. Test upload ordering and file-write prevention.
4. Test threshold, headers, window reset and concurrency in one process.
5. Document restart and multi-instance limitations; do not add Redis tests.

**Done when:** implemented v1 policy is exercised and regression-tested without asserting unimplemented account or distributed behaviour.

### Phase 3 — Main business API workflows

1. Registration/login/logout/profile.
2. Patient booking/list/cancel.
3. Doctor appointment/profile/dashboard operations.
4. Admin doctor and appointment operations.
5. Payment provider success/failure via controlled mocks.

**Done when:** the HTTP routes, middleware, Mongoose and controller contracts work together under an isolated test DB.

### Phase 4 — Patient and Admin/Doctor component tests

1. Configure Vitest/RTL/jsdom/MSW in patient app.
2. Test patient login, booking, appointments, profile and 429 behaviour.
3. Configure the same stack in admin app.
4. Test admin and doctor role-specific workflows and 429 behaviour.

**Done when:** critical user-visible success, empty, validation, loading, 401 and 429 states are covered.

### Phase 5 — E2E, CI and broader checks

1. Add a small Playwright suite for the patient booking journey and admin/doctor critical journey.
2. Add GitHub Actions for backend, frontend and admin test/lint/build commands.
3. Add load/security testing only for concrete requirements (especially rate limits, appointment contention and payment ownership).

**Done when:** PRs run the deterministic suite automatically and a small set of browser tests protects complete journeys.

## 20. Acceptance checklist for Stage 5

- [ ] A backend test can import the Express app without starting a server or connecting to development MongoDB.
- [ ] Backend unit tests use `node:test` and `node:assert/strict`.
- [ ] Supertest exercises representative actual routes.
- [ ] MongoDB integration tests use an isolated ephemeral DB and explicitly create appointment indexes.
- [ ] Tests cannot fall back to the development or production Mongo URI.
- [ ] Cloudinary and Razorpay tests make no live network calls.
- [ ] Every protected route is checked for missing/invalid/wrong-role authentication.
- [ ] Ownership tests cover patient and doctor resource isolation.
- [ ] The full route matrix has representative happy, invalid, unauthorized and failure scenarios.
- [ ] Rate-limit thresholds, keys, headers, upload order, fixed-window behaviour and frontend 429 notifications are covered.
- [ ] Proposed account/email limiter, Redis, auto-retry and multi-instance shared quotas are not represented as current functionality.
- [ ] Patient and admin/doctor component tests cover the important user journeys.
- [ ] `docs/testing-strategy.md` is maintained as implementation details evolve.
- [ ] CI runs backend tests, both frontend test suites, and frontend lint/build checks.

---

## References for tool APIs

- [Node.js test runner](https://nodejs.org/api/test.html)
- [Supertest](https://github.com/forwardemail/supertest)
- [Vitest getting started and compatibility](https://vitest.dev/guide/)
- [Vite compatibility](https://vite.dev/guide/)
- [React Testing Library](https://testing-library.com/docs/react-testing-library/intro/)
- [Testing Library user-event](https://testing-library.com/docs/user-event/intro/)
- [Mock Service Worker](https://mswjs.io/docs/)
- [mongodb-memory-server binary downloads and version pinning](https://typegoose.github.io/mongodb-memory-server/docs/guides/binary-downloads/)
- [Playwright Test](https://playwright.dev/docs/intro)
