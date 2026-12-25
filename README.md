# AV Mobile Accessories

A beginner-friendly full-stack e-commerce web application for mobile covers, GaN fast chargers, braided USB-C cables, wireless earbuds, and power banks.

## Tech Stack
- **Frontend:** HTML5, Tailwind CSS, Vanilla JavaScript (light & dark mode, responsive)
- **Backend:** Node.js & Express.js
- **Database:** SQLite (Node.js built-in `node:sqlite`, zero C++ compile step)
- **Security:** `bcryptjs` password hashing & HTTP-only cookie sessions stored in SQLite
- **SEO:** Clean `/blog/:slug` URLs, meta tags, canonical links, Open Graph, JSON-LD, `sitemap.xml`, and `robots.txt`

## Features
- Storefront homepage with hero section, 5 categories, 10 sample products, search, filters & sorting
- Shopping cart (guest `localStorage` + auto-sync to SQLite upon login)
- Customer registration & login
- Coupon validation (`AV10`, `WELCOME100`) & Cash on Delivery (COD) checkout
- Customer order history (`/orders.html`)
- Protected Admin Dashboard (`/admin.html`) — manage products, prices, categories, discounts, and order status
- 3 SEO-friendly technical blog articles (`/blog`)

## Run Locally (Node.js 22.5+ required)
```bash
npm install
npm run seed
npm start
```
Then open `http://localhost:3000`.

### Default Admin Account (change in production!)
- **Email:** `admin@gmail.com`
- **Password:** `Admin@123` (stored as a `bcrypt` hash in SQLite)

## Deploy on Render (Recommended for Express + SQLite)
1. Push this repo to GitHub.
2. On [Render](https://render.com), click **New → Blueprint** (uses `render.yaml`) or **New → Web Service**.
3. Set Build Command: `npm install` and Start Command: `npm start`.
4. Add environment variables (`NODE_ENV=production`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`).
