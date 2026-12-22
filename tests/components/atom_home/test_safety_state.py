"""Unconfirmed alarms (safety_state.py, W02 of the audit of 22.12.2026): python3 tests/components/atom_home/test_safety_state.py"""
import pathlib
import sys
import unittest
from datetime import datetime, timezone

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import ha_stub  # noqa: E402

mod = ha_stub.load("safety_state")
T = datetime(2026, 12, 22, 9, 0, tzinfo=timezone.utc)
LEAK = "binary_sensor.bath_leak_water_leak"


class St:
    def __init__(self, state, device_class="moisture", entity_id=LEAK, at=T):
        self.state, self.entity_id, self.last_changed = state, entity_id, at
        self.attributes = {"device_class": device_class} if device_class else {}


class Ledger(unittest.TestCase):
    def make(self, stored=None, known=lambda _e: True):
        saved = []

        async def load():
            return stored

        ledger = mod.SafetyState(load, lambda data: saved.append(data()), known)
        ha_stub.run(ledger.async_load())
        return ledger, saved

    def test_an_alarm_is_kept_through_silence_and_a_restart_until_the_same_sensor_says_off(self):
        ledger, saved = self.make()
        ledger.changed(LEAK, St("on"))
        for silent in ("unavailable", "unknown"):
            ledger.changed(LEAK, St(silent, device_class=None))  # a silent entity may carry no attributes
        self.assertEqual(ledger.alarms, {LEAK: T.isoformat()})
        again, resaved = self.make(saved[-1])
        again.reconcile([St("unavailable", device_class=None)])
        self.assertEqual(again.alarms, {LEAK: T.isoformat()})
        again.changed(LEAK, St("off"))
        self.assertEqual((again.alarms, resaved[-1]), ({}, {"alarms": {}}))

    def test_dry_while_the_integration_was_not_running_is_forgotten_at_start(self):
        ledger, _ = self.make({"alarms": {LEAK: T.isoformat()}})
        ledger.reconcile([St("off")])
        self.assertEqual(ledger.alarms, {})

    def test_only_protection_sensors_are_noted(self):
        ledger, saved = self.make()
        ledger.changed("binary_sensor.door", St("on", "door", "binary_sensor.door"))
        ledger.changed("switch.kettle", St("on", "moisture", "switch.kettle"))
        self.assertEqual((ledger.alarms, saved), ({}, []))
        for cls in ("gas", "smoke", "carbon_monoxide", "moisture"):
            ledger.changed(f"binary_sensor.{cls}", St("on", cls, f"binary_sensor.{cls}"))
        self.assertEqual(len(ledger.alarms), 4)

    def test_a_reload_that_takes_the_entity_away_keeps_the_note_and_a_removed_sensor_drops_it(self):
        here = {LEAK}
        ledger, _ = self.make(known=lambda e: e in here)
        ledger.changed(LEAK, St("on"))
        ledger.changed(LEAK, None)
        self.assertIn(LEAK, ledger.alarms)
        here.clear()
        ledger.changed(LEAK, None)
        self.assertEqual(ledger.alarms, {})

    def test_the_start_stays_the_first_one_while_the_sensor_stays_wet(self):
        ledger, _ = self.make()
        ledger.changed(LEAK, St("on"))
        ledger.changed(LEAK, St("unavailable", device_class=None))
        ledger.changed(LEAK, St("on", at=T.replace(hour=15)))  # back after a restart, still wet
        self.assertEqual(ledger.alarms, {LEAK: T.isoformat()})

    def test_a_renamed_silent_sensor_keeps_its_alarm_in_either_order_of_events(self):
        new = "binary_sensor.boiler_room_water_leak"
        for removed_first in (False, True):
            here = {LEAK}
            ledger, saved = self.make(known=lambda e: e in here)
            ledger.changed(LEAK, St("on"))
            ledger.changed(LEAK, St("unavailable", device_class=None))
            here.clear(), here.add(new)
            steps = [lambda: ledger.renamed(LEAK, new), lambda: ledger.changed(LEAK, None)]
            for step in reversed(steps) if removed_first else steps:
                step()
            self.assertEqual(ledger.alarms, {new: T.isoformat()}, f"removed first: {removed_first}")
            self.assertEqual(saved[-1], {"alarms": {new: T.isoformat()}})

    def test_renaming_a_sensor_without_an_alarm_notes_nothing(self):
        ledger, saved = self.make()
        ledger.renamed(LEAK, "binary_sensor.other")
        self.assertEqual((ledger.alarms, saved), ({}, []))

    def test_what_was_stored_badly_is_ignored(self):
        for stored in (None, {"alarms": []}, {"alarms": {LEAK: 5}}, "x"):
            self.assertEqual(self.make(stored)[0].alarms, {})


if __name__ == "__main__":
    unittest.main()
