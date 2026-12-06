const baseUrl = process.env.BOTKIT_API_URL;
const userAToken = process.env.BOTKIT_TOKEN_USER_A;
const userBToken = process.env.BOTKIT_TOKEN_USER_B;
const categoryId = process.env.BOTKIT_TEST_CATEGORY_ID;

if (!baseUrl || !userAToken || !userBToken || !categoryId) {
  throw new Error(
    "Set BOTKIT_API_URL, BOTKIT_TOKEN_USER_A, BOTKIT_TOKEN_USER_B, and BOTKIT_TEST_CATEGORY_ID before running this script.",
  );
}

const apiUrl = new URL("/api/platform/writers/", baseUrl);

async function request(path, { token, method = "GET", body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const response = await fetch(new URL(path.replace(/^\//, ""), apiUrl), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = text;
  }
  return { response, data };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function expectStatus(path, options, expectedStatus, description) {
  const { response } = await request(path, options);
  assert(
    response.status === expectedStatus,
    `${description}: expected ${expectedStatus}, received ${response.status}`,
  );
  console.log(`PASS ${description}`);
}

await expectStatus(
  "",
  { token: "invalid-token" },
  401,
  "invalid token rejected",
);

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const writerAResult = await request("", {
  token: userAToken,
  method: "POST",
  body: { title: `Botkit integration test A ${suffix}` },
});
assert(writerAResult.response.status === 200, "User A writer creation failed");
const writerA = writerAResult.data;
assert(writerA?.id, "Writer create response must include id");
assert(writerA.isPublished === false, "Writer must default to unpublished");
console.log("PASS writer create returns id and defaults to unpublished");

await expectStatus(
  `/${encodeURIComponent(writerA.id)}`,
  { token: userBToken, method: "PATCH", body: { title: "Not mine" } },
  404,
  "another user's writer rejected",
);

const articleAResult = await request(
  `/${encodeURIComponent(writerA.id)}/articles`,
  {
    token: userAToken,
    method: "POST",
    body: {
      title: `Botkit article A ${suffix}`,
      description: "<p>Botkit integration test article</p>",
    },
  },
);
assert(
  articleAResult.response.status === 200,
  "User A article creation failed",
);
const articleA = articleAResult.data;
assert(articleA?.id, "Article create response must include id");
assert(articleA.isPublished === false, "Article must default to unpublished");
console.log("PASS article create returns id and defaults to unpublished");

await expectStatus(
  `/${encodeURIComponent(writerA.id)}/articles/${encodeURIComponent(articleA.id)}`,
  { token: userBToken, method: "PATCH", body: { title: "Not mine" } },
  404,
  "another user's article rejected",
);

await expectStatus(
  `/${encodeURIComponent(writerA.id)}/articles/${encodeURIComponent(articleA.id)}`,
  {
    token: userAToken,
    method: "PATCH",
    body: { writerId: writerA.id },
  },
  400,
  "article PATCH rejects writerId",
);

await expectStatus(
  `/${encodeURIComponent(writerA.id)}/articles/${encodeURIComponent(articleA.id)}`,
  {
    token: userAToken,
    method: "PATCH",
    body: { viewCount: 123 },
  },
  400,
  "article PATCH rejects viewCount",
);

const writerPatch = await request(`/${encodeURIComponent(writerA.id)}`, {
  token: userAToken,
  method: "PATCH",
  body: {
    description: "Botkit test writer",
    imageUrl: "https://example.com/botkit-test.png",
    categoryId,
  },
});
assert(writerPatch.response.status === 200, "Writer setup failed");

const articlePublishPath = `/${encodeURIComponent(writerA.id)}/articles/${encodeURIComponent(articleA.id)}/publish`;
await expectStatus(
  articlePublishPath,
  { token: userAToken, method: "POST" },
  200,
  "article publishes with POST",
);

await expectStatus(
  `/${encodeURIComponent(writerA.id)}/publish`,
  { token: userAToken, method: "POST" },
  200,
  "writer publishes with POST",
);

const writerBResult = await request("", {
  token: userBToken,
  method: "POST",
  body: { title: `Botkit integration test B ${suffix}` },
});
assert(writerBResult.response.status === 200, "User B writer creation failed");
const writerB = writerBResult.data;
assert(writerB?.id, "User B writer create response must include id");

const articleBResult = await request(
  `/${encodeURIComponent(writerB.id)}/articles`,
  {
    token: userBToken,
    method: "POST",
    body: { title: `Botkit article B ${suffix}` },
  },
);
assert(
  articleBResult.response.status === 200,
  "User B article creation failed",
);
const articleB = articleBResult.data;
assert(articleB?.id, "User B article create response must include id");

await expectStatus(
  `/${encodeURIComponent(writerA.id)}/articles/reorder`,
  {
    token: userAToken,
    method: "POST",
    body: {
      list: [
        { id: articleA.id, position: 2 },
        { id: articleB.id, position: 1 },
      ],
    },
  },
  404,
  "reorder rejects a foreign article id",
);

await expectStatus(
  `/${encodeURIComponent(writerA.id)}/articles/${encodeURIComponent(articleA.id)}/unpublish`,
  { token: userAToken, method: "POST" },
  200,
  "article unpublishes with POST",
);

const writersResult = await request("", { token: userAToken });
assert(writersResult.response.status === 200, "Writer list request failed");
const updatedWriterA = writersResult.data.find(({ id }) => id === writerA.id);
assert(
  updatedWriterA?.isPublished === false,
  "Writer must unpublish after its last published article is unpublished",
);
console.log("PASS last published article unpublishes its writer");
