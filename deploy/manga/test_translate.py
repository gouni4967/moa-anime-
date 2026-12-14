import unittest
from translate import bubbles


def row(b=1, p=1, w=1, x=25, y=25, bw=25, bh=25, conf=95, text="本"):
    return f"5\t1\t{b}\t{p}\t1\t{w}\t{x}\t{y}\t{bw}\t{bh}\t{conf}\t{text}"


class TestBubbles(unittest.TestCase):
    def test_bubbles(self):
        cases = [
            (
                "merge_union_and_separate",
                "\n".join([
                    row(1, 1, 1, 25, 25, 10, 10, 95, "日本"),
                    row(1, 1, 2, 50, 50, 25, 25, 80, "語"),
                    row(1, 2, 1, 25, 50, 25, 25, 90, "漫"),
                    row(2, 1, 1, 50, 25, 25, 25, 90, "画"),
                ]),
                [
                    {"original": "日本語", "x": 0.25, "y": 0.25, "width": 0.5, "height": 0.5},
                    {"original": "漫", "x": 0.25, "y": 0.5, "width": 0.25, "height": 0.25},
                    {"original": "画", "x": 0.5, "y": 0.25, "width": 0.25, "height": 0.25},
                ],
            ),
            ("short_row", "5\t1\t1\t1", []),
            ("outside_image", "\n".join([row(x=-5), row(y=-5), row(x=90, bw=20), row(y=90, bh=20)]), []),
            ("low_confidence", row(conf=39), []),
            ("latin_only", row(text="Hello"), []),
            ("over_240_chars", row(text="本" * 241), []),
        ]
        for name, tsv, expected in cases:
            with self.subTest(name=name):
                self.assertEqual(bubbles(tsv, 100, 100), expected)

    def test_cap_24_paragraphs(self):
        tsv = "\n".join(row(b=i, p=1) for i in range(1, 30))
        self.assertEqual(len(bubbles(tsv, 100, 100)), 24)


if __name__ == "__main__":
    unittest.main()
