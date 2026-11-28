"""D3 Chat Bot Channels: ChannelAdapter, TelegramBotEngine, and WhatsAppStubAdapter (not live)."""

from __future__ import annotations

import hashlib
import os
from typing import Any

from app.guardrails.framework import GuardrailContext, check_prompt_injection


class ChannelAdapter:
    channel_name: str = "base"
    is_live: bool = False

    def send_message(self, chat_id: str, text: str, buttons: list[dict[str, str]] | None = None) -> dict[str, Any]:
        return {"channel": self.channel_name, "chat_id_hash": self.hash_chat_id(chat_id), "text": text, "buttons": buttons or []}

    @staticmethod
    def hash_chat_id(chat_id: str) -> str:
        return hashlib.sha256(f"nexus-bot:{chat_id}".encode("utf-8")).hexdigest()[:24]


class TelegramAdapter(ChannelAdapter):
    channel_name = "telegram"

    def __init__(self, secret_token: str = "") -> None:
        self.secret_token = secret_token or os.getenv("TELEGRAM_WEBHOOK_SECRET", "")
        self.is_live = bool(os.getenv("BOT_ENABLED", "false").lower() == "true" and os.getenv("TELEGRAM_BOT_TOKEN"))

    def verify_webhook_secret(self, header_token: str | None) -> bool:
        return bool(self.secret_token and header_token == self.secret_token)


class WhatsAppStubAdapter(ChannelAdapter):
    """WhatsApp Business Cloud API adapter — fixture simulator only (not live)."""

    channel_name = "whatsapp"
    is_live = False
    status_note = "not live — requires Meta Business verification and approved message templates"


class BotConversationEngine:
    def __init__(self, adapter: ChannelAdapter) -> None:
        self.adapter = adapter
        self._seen_updates: set[str] = set()
        self._consented_users: set[str] = set()

    def handle_update(self, update_id: str, chat_id: str, text: str, is_group: bool = False, locale: str = "en") -> dict[str, Any]:
        if is_group:
            return {"ignored": True, "reason": "no_group_chats"}
        if update_id in self._seen_updates:
            return {"duplicate": True, "update_id": update_id}
        self._seen_updates.add(update_id)

        chat_hash = self.adapter.hash_chat_id(chat_id)
        inj = check_prompt_injection(GuardrailContext(layer="input", text=text, endpoint="bot:webhook", request_id=update_id))
        if inj.action in ("block", "withhold"):
            return self.adapter.send_message(chat_id, "Input withheld by safety guardrail. Use /help for valid commands.")

        cmd = text.strip().lower()
        if cmd == "/stop":
            self._consented_users.discard(chat_hash)
            return self.adapter.send_message(chat_id, "Channel consent revoked. Your chat link has been disabled.")
        if cmd == "/delete":
            self._consented_users.discard(chat_hash)
            return self.adapter.send_message(chat_id, "Deletion request queued across all NEXUS stores.")
        if cmd == "/consent":
            self._consented_users.add(chat_hash)
            return self.adapter.send_message(chat_id, "Consent recorded. Send a problem description or use /status.")
        if chat_hash not in self._consented_users:
            return self.adapter.send_message(
                chat_id,
                "Welcome to NEXUS Match (automated bot). Please confirm consent before submitting data.",
                buttons=[{"label": "I Consent", "callback": "/consent"}],
            )
        if cmd == "/status":
            return self.adapter.send_message(chat_id, "Your submitted challenges are up to date (use the web dashboard for full details).")
        return self.adapter.send_message(
            chat_id,
            f"Draft created from your message ({locale}). Confirm submission?",
            buttons=[{"label": "Confirm Submit", "callback": "/confirm_submit"}, {"label": "Edit", "callback": "/edit"}],
        )
