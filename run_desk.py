"""Local-only fixture runner. The host app must provide its own authorization."""

from flask import Flask, redirect, request, abort
from sybil_research import create_blueprint


def make_app():
    app = Flask(__name__)

    @app.before_request
    def local_only():
        if request.headers.get("X-Forwarded-For"):
            abort(403)
        if request.host.split(":")[0] not in ("127.0.0.1", "localhost"):
            abort(403)
        if (
            request.headers.get("Sec-Fetch-Site") == "cross-site"
            and request.method != "GET"
        ):
            abort(403)

    app.config["SYBIL_RESEARCH_AUTH"] = lambda: (
        request.remote_addr in ("127.0.0.1", "::1")
    )
    app.register_blueprint(create_blueprint())

    @app.get("/")
    def start():
        return redirect("/research/desk/")

    return app


if __name__ == "__main__":
    make_app().run(host="127.0.0.1", port=5056, debug=False)
