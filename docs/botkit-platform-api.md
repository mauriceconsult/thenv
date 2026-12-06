# Botkit platform API

These endpoints accept a Clerk OAuth access token in `Authorization: Bearer <token>`.
They verify it with this application’s `CLERK_SECRET_KEY`; ownership comes from the
verified token and database relations, not a request `userId`.

| Method    | Path                                                              | Purpose                                                              |
| --------- | ----------------------------------------------------------------- | -------------------------------------------------------------------- |
| GET, POST | `/api/platform/writers`                                           | List the caller’s writers / create one                               |
| PATCH     | `/api/platform/writers/{writerId}`                                | Update an owned writer                                               |
| POST      | `/api/platform/writers/{writerId}/publish`                        | Publish an owned writer                                              |
| POST      | `/api/platform/writers/{writerId}/unpublish`                      | Unpublish an owned writer                                            |
| GET, POST | `/api/platform/writers/{writerId}/articles`                       | List / create articles for an owned writer                           |
| PATCH     | `/api/platform/writers/{writerId}/articles/{articleId}`           | Update an owned article                                              |
| POST      | `/api/platform/writers/{writerId}/articles/{articleId}/publish`   | Publish an owned article                                             |
| POST      | `/api/platform/writers/{writerId}/articles/{articleId}/unpublish` | Unpublish an owned article                                           |
| POST      | `/api/platform/writers/{writerId}/articles/reorder`               | Reorder articles with `{ "list": [{ "id": "...", "position": 1 }] }` |

Writer create requests accept `{ "title": "..." }`. Article create requests require a
title and optionally accept description, image, media, gallery, and audio fields.
`Article.description` is the article body as Quill-generated HTML. Writers and articles
are unpublished by default; publishing is only available through the dedicated publish
endpoint. Article PATCH accepts only title, description, imageUrl, mediaFormat,
mediaUrl, mediaCaption, galleryUrls, and audioUrl. There are no platform delete
endpoints. When the last published article is unpublished or deleted through the web
API, its writer is unpublished as well.

## Manual authorization check

Use two valid OAuth access tokens for different Clerk users. The script creates test
writers and articles and does not delete them:

```powershell
$env:BOTKIT_API_URL = "https://your-app.example"
$env:BOTKIT_TOKEN_USER_A = "<user A OAuth access token>"
$env:BOTKIT_TOKEN_USER_B = "<user B OAuth access token>"
$env:BOTKIT_TEST_CATEGORY_ID = "<existing category id>"
node scripts/test-botkit-platform.mjs
```

The script checks invalid-token rejection, cross-user writer/article access, strict
PATCH fields, unpublished create defaults, foreign article IDs during PATCH and
reorder, and the last-published-article rule. The category ID is needed to publish
the test writer. It reads only the explicitly supplied process environment variables;
it does not load `.env`.

## Clerk OAuth application

In the Clerk Dashboard, select the `Max_blog` instance and create an OAuth application
named `Botkit_max` with these settings:

- Client type: public
- Grant: Authorization Code with PKCE enabled
- Redirect URI: `http://127.0.0.1:4321/callback`
- Scopes: `email`, `profile`, and `offline_access`

Clerk generated the `_max` suffix for the application name. Use the resulting public
client ID and the instance endpoints below; do not configure a client secret.

- Client ID: `AwvgEJiGXiyGTQGx`
- Discovery URL: `https://moving-whale-4099.clerk.accounts.dev/.well-known/openid-configuration`
- Authorize URL: `https://moving-whale-4099.clerk.accounts.dev/oauth/authorize`
- Token URL: `https://moving-whale-4099.clerk.accounts.dev/oauth/token`
- User info URL: `https://moving-whale-4099.clerk.accounts.dev/oauth/userinfo`

Configure Botkit with those values and the registered callback. Do not configure a
client secret: the public application uses PKCE.
