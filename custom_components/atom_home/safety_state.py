"""Alarms of gas, smoke and water sensors whose end was never confirmed (audit 22.12.2026, W02).

A sensor that reports «утечка» and then falls silent kept its alarm only in the memory of an open panel: another tablet, a reload or
twelve hours lost it. The integration notes when such a sensor turns on and forgets it only when the same sensor says off (or is removed
from the house); «unavailable» and «unknown» keep the note. The panel reads it, nothing here commands anything.
"""
from __future__ import annotations

from typing import Any, Callable

STORAGE_KEY = "atom_home.safety"
STORAGE_VERSION = 1
CLASSES = frozenset({"gas", "smoke", "carbon_monoxide", "moisture"})


class SafetyState:
    def __init__(self, load: Callable[[], Any], save: Callable[[Callable[[], dict]], None], known: Callable[[str], bool]) -> None:
        self._load, self._save, self._known = load, save, known
        self.alarms: dict[str, str] = {}

    async def async_load(self) -> None:
        data = await self._load()
        kept = data.get("alarms") if isinstance(data, dict) else None
        if isinstance(kept, dict):
            self.alarms = {k: v for k, v in kept.items() if isinstance(k, str) and isinstance(v, str)}

    def changed(self, entity_id: str, state: Any) -> None:
        """One binary sensor's new state; `None` — it left the state machine."""
        if not entity_id.startswith("binary_sensor."):
            return
        if state is None:
            # an integration that reloads takes its entities away for a moment: only one gone from the house is forgotten
            if entity_id in self.alarms and not self._known(entity_id):
                self._drop(entity_id)
            return
        if state.state == "off":
            if entity_id in self.alarms:
                self._drop(entity_id)
        elif state.state == "on" and state.attributes.get("device_class") in CLASSES:
            since = state.last_changed.isoformat()
            if self.alarms.get(entity_id) != since:
                self.alarms[entity_id] = since
                self._save(self._data)

    def reconcile(self, states: list[Any]) -> None:
        """Once Home Assistant is up: what already stands on, and what dried while the integration was not running."""
        for state in states:
            self.changed(state.entity_id, state)
        for entity_id in [e for e in self.alarms if not self._known(e)]:
            self._drop(entity_id)

    def _drop(self, entity_id: str) -> None:
        del self.alarms[entity_id]
        self._save(self._data)

    def _data(self) -> dict:
        return {"alarms": dict(self.alarms)}
