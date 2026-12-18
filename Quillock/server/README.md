# Signaling server

Run locally:

```bash
cd server
npm install
npm start
```

The server listens on `http://localhost:3001` by default. Set `PORT` to change it.

In production, lock down `cors.origin` to your website's domain and add authentication.
