import assert from "node:assert/strict";
import test from "node:test";
import app from "../src/app.js";

test("GET /health returns 503 when MongoDB is disconnected", async () => {
  const server = app.listen(0);
  const { port } = server.address();

  try {
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.service, "mern-ml-backend");
    assert.equal(body.database, "disconnected");
  } finally {
    server.close();
  }
});

test("POST /api/ml/predict rejects unauthenticated requests", async () => {
  const server = app.listen(0);
  const { port } = server.address();

  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/ml/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "hello world" }),
    });
    assert.equal(res.status, 401);
  } finally {
    server.close();
  }
});

test("GET /api/instagram/dashboard rejects unauthenticated requests", async () => {
  const server = app.listen(0);
  const { port } = server.address();

  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/instagram/dashboard`);
    assert.equal(res.status, 401);
  } finally {
    server.close();
  }
});
