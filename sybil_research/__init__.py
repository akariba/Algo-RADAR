"""Opt-in Flask research extension. No network, brokers or persistent data writes."""

from .risk import research_risk
from .book import BASES, connect
from .events import research_events
from .scenario import event_loss


def create_blueprint():
    import json
    from flask import Blueprint, request, jsonify, render_template, abort, current_app
    from werkzeug.exceptions import BadRequest

    bp = Blueprint(
        "sybil_research",
        __name__,
        template_folder="templates",
        static_folder="static",
        static_url_path="/assets",
        url_prefix="/research/desk",
    )

    @bp.before_request
    def guard():
        authorize = current_app.config.get("SYBIL_RESEARCH_AUTH")
        if not callable(authorize) or not authorize():
            abort(403)

    @bp.after_request
    def policy(response):
        response.headers["Cache-Control"] = "private, no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; object-src 'none'; "
            "frame-ancestors 'none'; base-uri 'none'; form-action 'self'; style-src 'self' 'unsafe-inline'"
        )
        return response

    @bp.get("/")
    def desk():
        return render_template("sybil_desk.html", bases=BASES)

    @bp.get("/world")
    def contralune():
        """Serve the browser-only study under the existing desk access policy."""
        from flask import redirect, url_for

        return redirect(url_for(".static", filename="contralune/index.html"))

    @bp.get("/api/events")
    def events():
        try:
            return jsonify(research_events(request.args.get("as_of")))
        except ValueError as exc:
            return jsonify(error=str(exc)), 400

    def unique(pairs):
        obj = {}
        for key, value in pairs:
            if key in obj:
                raise ValueError("Duplicate field in JSON.")
            obj[key] = value
        return obj

    @bp.post("/api/<operation>")
    def calculate(operation):
        if operation not in {"scenario", "risk", "book"}:
            abort(404)
        if request.mimetype != "application/json":
            return jsonify(error="JSON required."), 415
        if request.content_length is None or request.content_length > 500000:
            abort(413)
        try:
            data = json.loads(request.get_data(), object_pairs_hook=unique)
            if not isinstance(data, dict):
                raise ValueError("Expected an object.")
            if operation == "book":
                if set(data) - {
                    "weights",
                    "moves",
                    "base",
                    "usd_move",
                    "hedge",
                    "window",
                    "cost_bps",
                }:
                    raise ValueError("Unexpected portfolio field.")
                return jsonify(connect(**data))
            if operation == "scenario":
                if set(data) - {"positions", "shocks", "hedge"}:
                    raise ValueError("Unexpected scenario field.")
                return jsonify(event_loss(**data))
            if set(data) - {
                "hedge",
                "window",
                "cost_bps",
                "portfolio_returns",
                "hedge_returns",
            }:
                raise ValueError("Unexpected return field.")
            if ("portfolio_returns" in data or "hedge_returns" in data) and (
                not isinstance(data.get("portfolio_returns"), dict)
                or not isinstance(data.get("hedge_returns"), dict)
            ):
                raise ValueError("Supply two non-null return maps.")
            return jsonify(research_risk(**data))
        except (
            ValueError,
            TypeError,
            KeyError,
            OverflowError,
            RecursionError,
            BadRequest,
        ) as exc:
            return jsonify(
                error=str(exc)
                if type(exc) is ValueError
                else "Invalid or incomplete request."
            ), 400

    return bp
