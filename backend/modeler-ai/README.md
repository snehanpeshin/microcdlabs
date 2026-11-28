# Modeler design assistant

With Node 22+, run these commands from the repository root. The approved server key belongs in the ignored backend/.env.local file.

    npm run package:site
    node --env-file=backend/.env.local backend/modeler-ai/local.mjs

Open http://127.0.0.1:4175/modeler/#solid and select **Radial well pattern → OpenAI creator and footprint optimizer**. Review the proposed dimensions and the 3D preview before adding wells. Optimization preserves count, diameter, and depth. Its objective is the smallest pitch circle satisfying the current profile’s wall and spacing constraints, rounded up to the next 0.001 mm.

For hosted use, route GET and POST /api/modeler/design to the HTTP API v2 handler in handler.mjs. Include modeler/well-geometry.js at its repository-relative path. Provide OPENAI_API_KEY through private runtime configuration. Configure authentication and per-user usage limits before exposing the paid endpoint to site visitors. The static website discovers the service on the same origin. The local server binds to loopback for development.
