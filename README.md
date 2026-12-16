# Sequenzy GitHub Action

Official GitHub Action for sending transactional emails, syncing subscribers, and triggering lifecycle events with [Sequenzy](https://sequenzy.com).

Zero runtime dependencies (native Node.js 20 `fetch`).

## Send a transactional email

```yaml
- name: Send deploy notification
  uses: Sequenzy/sequenzy-action@v1
  with:
    api_key: ${{ secrets.SEQUENZY_API_KEY }}
    action: send_email
    to: team@example.com
    slug: release-notification
    variables: '{"version": "${{ github.ref_name }}"}'
    idempotency_key: "release-${{ github.run_id }}"
```

Or send direct HTML without a saved template slug:

```yaml
- name: Send inline email
  uses: Sequenzy/sequenzy-action@v1
  with:
    api_key: ${{ secrets.SEQUENZY_API_KEY }}
    action: send_email
    to: team@example.com
    subject: "Deployed ${{ github.sha }}"
    body: "<p>Production deployment succeeded.</p>"
```

## Trigger a lifecycle event

```yaml
- name: Trigger release event
  uses: Sequenzy/sequenzy-action@v1
  with:
    api_key: ${{ secrets.SEQUENZY_API_KEY }}
    action: trigger_event
    email: ops@example.com
    event: release.published
    event_id: "release-${{ github.ref_name }}"
    properties: '{"tag": "${{ github.ref_name }}"}'
```

## Add or update a subscriber

```yaml
- name: Sync subscriber
  uses: Sequenzy/sequenzy-action@v1
  with:
    api_key: ${{ secrets.SEQUENZY_API_KEY }}
    action: add_subscriber
    email: user@example.com
    first_name: Ada
    tags: "beta, github"
    lists: "[]"
```

## Add or remove a tag

```yaml
- name: Add tag
  uses: Sequenzy/sequenzy-action@v1
  with:
    api_key: ${{ secrets.SEQUENZY_API_KEY }}
    action: add_tag
    email: user@example.com
    tag: "early-access"
```

## Outputs

- `email_send_id` — Delivery receipt ID returned by `send_email`
- `job_id` — Queue job ID returned by `send_email` (when present)
- `response_json` — Raw JSON response from the Sequenzy API

## Security

- Uses `redirect: "error"` so the `Authorization: Bearer` header is never forwarded across HTTP redirects.
- Verifies `success === true` and a non-empty `emailSendId` receipt on `send_email`.
- Escapes `GITHUB_OUTPUT` writes with random multiline delimiters.

## License

MIT
