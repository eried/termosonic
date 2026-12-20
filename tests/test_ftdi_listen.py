"""Offline tests with a fake FTDI driver. No hardware needed."""
import ctypes as ct
import itertools
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import ftdi_listen as f  # noqa: E402


class FakeDll:
    """Records every call. Any function outside the allowed list fails the test."""

    def __init__(self, chunks, fail=None):
        self.calls, self.chunks, self.fail = [], iter(chunks), fail

    def __getattr__(self, name):
        if name not in f.ALLOWED:
            raise AssertionError(f"touched {name}")

        def fn(*args):
            self.calls.append((name, [getattr(a, "value", None) for a in args]))
            if name == self.fail:
                return 4
            if name == "FT_Read":
                chunk = next(self.chunks, b"")
                ct.memmove(args[1], chunk, len(chunk))
                args[3]._obj.value = len(chunk)
            return 0
        return fn


def ticking():
    c = itertools.count()
    return lambda: next(c) * 0.1


class Listen(unittest.TestCase):
    def test_collects_data_and_closes_without_touching_mode(self):
        dll = FakeDll([b"abc", b"", b"de"])
        data, log = f.listen(f.Driver(dll), "X", 1.0, None, clock=ticking())
        self.assertEqual(data, b"abcde")
        self.assertEqual([n for _, n in log], [3, 2])
        names = [n for n, _ in dll.calls]
        self.assertNotIn("FT_SetBitMode", names)
        self.assertEqual(names[-1], "FT_Close")

    def test_sync_fifo_is_reset_before_close(self):
        dll = FakeDll([])
        f.listen(f.Driver(dll), "X", 0.5, 0x40, clock=ticking())
        self.assertEqual([a[2] for n, a in dll.calls if n == "FT_SetBitMode"], [0, 0x40, 0])
        self.assertEqual(dll.calls[-1][0], "FT_Close")

    def test_read_error_still_closes(self):
        dll = FakeDll([], fail="FT_Read")
        with self.assertRaises(OSError):
            f.listen(f.Driver(dll), "X", 1.0, None, clock=ticking())
        self.assertEqual(dll.calls[-1][0], "FT_Close")

    def test_no_write_or_eeprom_function_is_reachable(self):
        self.assertFalse([n for n in f.ALLOWED if "Write" in n or "EE" in n or "Program" in n or "Erase" in n])
        with self.assertRaises(AttributeError):
            f.Driver(FakeDll([])).call("FT_Write")


if __name__ == "__main__":
    unittest.main()
