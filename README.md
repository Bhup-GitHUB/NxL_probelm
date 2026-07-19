# The N×L rate-limiting problem

Run 10 servers that each enforce "100 req/s" and you have not built a 100 req/s
limiter. You have built a 1,000 req/s limiter.

This is a small Bun + TypeScript prototype that shows the leak with a naive
per-instance limiter, then fixes it with a single shared coordinator.
