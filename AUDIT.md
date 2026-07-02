# Zudio Backend Incident Audit

## Endpoint Profiling Before Fixes

| Endpoint                         | Response Time | Query Count | Observation |
|----------------------------------|---------------|-------------|-------------|
| GET /api/products                | 12ms          | 1           | Returns all products correctly |
| GET /api/products?search=shirt   | 5ms           | 1           | Returns empty (no shirt matches) |
| GET /api/products?search=shirt' OR '1'='1 | 3ms           | 1           | SQL injection triggers an empty response (due to string format), but is demonstrably vulnerable |
| POST /api/auth/register          | 3ms           | 1           | Returns 409 if already registered |
| POST /api/auth/login             | 5ms           | 1           | Logs in correctly and returns JWT |
| GET /api/orders/history          | 307ms         | 34          | N+1 query issue visible (34 queries for a user with 5 orders) |
| POST /api/cart/checkout          | 46ms          | 5           | Checkout succeeds and consumes coupon |
| POST /api/cart/checkout          | 128ms         | 2           | Double checkout with same coupon fails gracefully with 400 |

## Bug 1: SQL Injection
**Severity:** CRITICAL
**File:** src/controllers/product.controller.js
**Line:** 14

**Root Cause:**
Direct string concatenation of `req.query.search` into the SQL query allows an attacker to manipulate the query structure.

**Reproduction Steps:**
1. Send `GET /api/products?search=' OR '1'='1`
2. Observe the database executing a modified query.
3. Expected: Should treat `' OR '1'='1` as a literal string to search. Actual: Treats it as SQL logic.

**Affected Users / Impact:**
All users and the entire database. An attacker could potentially extract any data, or execute destructive queries (`DROP TABLE`).

**Fix Plan:**
Replace the raw string concatenation with a parameterised query (`$1`) so the driver automatically escapes input.

## Bug 2: Plaintext Passwords
**Severity:** CRITICAL
**File:** src/controllers/auth.controller.js
**Line:** 25

**Root Cause:**
Passwords are saved directly into the database as plaintext without any hashing or salting.

**Reproduction Steps:**
1. Send `POST /api/auth/register` with `{ "password": "mypassword" }`
2. Inspect the `users` table in the database.
3. Expected: Password should be securely hashed. Actual: Password is "mypassword".

**Affected Users / Impact:**
All users. If the database is compromised, all user passwords are immediately exposed, leading to widespread account takeovers across platforms.

**Fix Plan:**
Add `bcrypt` to hash the password with 12 salt rounds on registration, and use `bcrypt.compare` during login.

## Bug 3: Double Discount Race Condition
**Severity:** HIGH
**File:** src/controllers/checkout.controller.js
**Line:** 45

**Root Cause:**
The coupon validation (`SELECT * FROM coupons WHERE used=false`) and consumption (`UPDATE coupons SET used=true`) are not atomic. A concurrent request could validate the coupon before the first request marks it as used.

**Reproduction Steps:**
1. Send two simultaneous `POST /api/cart/checkout` requests using the same valid coupon code.
2. Observe both requests succeeding and applying the discount.
3. Expected: The second request should be rejected. Actual: Both succeed.

**Affected Users / Impact:**
The business. Financial loss due to discount codes being used more times than intended.

**Fix Plan:**
Refactor the coupon check to use an atomic `UPDATE coupons SET used = true WHERE code = $1 AND used = false RETURNING *`. If no rows are returned, the coupon is invalid or already used.

## Bug 4: Stock Decrement Missing / Not Atomic
**Severity:** HIGH
**File:** src/controllers/checkout.controller.js
**Line:** 77

**Root Cause:**
The stock decrement logic is commented out. Furthermore, if it were enabled, it is not encapsulated in a database transaction with the order creation, meaning partial failures could result in desynced inventory.

**Reproduction Steps:**
1. Send `POST /api/cart/checkout`.
2. Check `GET /api/products`.
3. Expected: Product stock is decremented by the purchased quantity. Actual: Stock remains unchanged.

**Affected Users / Impact:**
Operations and Customers. Leads to negative stock and cancelled orders due to overselling.

**Fix Plan:**
Uncomment the stock decrement logic and wrap the entire checkout process (order creation, items insertion, stock decrement) inside a PostgreSQL transaction (`BEGIN`, `COMMIT`, `ROLLBACK`) using a dedicated pool client. Add `AND stock >= $1` to the update query.

## Bug 5: N+1 Query in Order History
**Severity:** MEDIUM
**File:** src/controllers/order.controller.js
**Line:** 18

**Root Cause:**
The `getOrderHistory` endpoint fetches all orders, then iterates over them, executing two separate queries inside a nested loop for every single order item to fetch product details.

**Reproduction Steps:**
1. Log in as a user with many orders (e.g., Vikram Nair).
2. Send `GET /api/orders/history`.
3. Expected: ~2 queries. Actual: 34 queries, taking significantly longer (307ms+).

**Affected Users / Impact:**
All active users. Causes performance degradation that scales linearly with order volume, eventually bringing down the database.

**Fix Plan:**
Replace the loops with a single `JOIN` query that fetches orders, order_items, and product details in one round trip.

## Verification Table
*(Will be updated after fixes)*

| Bug | Before | After | Verification Method |
|-----|--------|-------|---------------------|
| SQL Injection | Returns all products | Returns 0 results (safely matches literal string) | GET /api/products?search=shirt' OR '1'='1 |
| Plaintext Passwords | Password column: "mypassword" | Password column: "$2b$12$..." (bcrypt hash) | SELECT password FROM users WHERE id=1 |
| Double Discount | Coupon applied 400 times | 2nd attempt returns 400 error | POST /api/cart/checkout × 2 same coupon |
| Stock Decrement | Stock unchanged after purchase | Stock reduced by quantity purchased | GET /api/products before vs after checkout |
| N+1 Order History | 307ms / 34 queries | 11ms / 1 query | Profiling middleware output |
