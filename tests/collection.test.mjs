import assert from "node:assert/strict";
import test from "node:test";
import {
  cardText,
  createCollectionRepository,
} from "../src/lib/collection-repository.ts";
test("collection filters/search are sent to the owner-scoped server before pagination", async () => {
  const mock = {
    rpc(name, args) {
      assert.equal(name, "read_note_collection");
      assert.deepEqual(args, {
        media_filter: "image",
        search_text: "orchid ideas",
        page_offset: 30,
      });
      return {
        abortSignal(signal) {
          assert.ok(signal);
          return Promise.resolve({
            data: {
              items: Array.from({ length: 31 }, (_, i) => ({ id: String(i) })),
              total: 100,
            },
          });
        },
      };
    },
  };
  const result = await createCollectionRepository(mock).read(
    "image",
    "  orchid  ideas ",
    30,
    new AbortController().signal,
  );
  assert.equal(result.items.length, 30);
  assert.equal(result.total, 100);
  assert.equal(result.hasMore, true);
  assert.equal(result.nextOffset, 60);
});
test("invalid queries never issue a request, and the final search page respects the existing cap", async () => {
  let calls = 0;
  const repo = createCollectionRepository({
    rpc() {
      calls++;
      return Promise.resolve({
        data: {
          items: Array.from({ length: 31 }, (_, i) => ({ id: String(i) })),
          total: 2000,
        },
      });
    },
  });
  await assert.rejects(() => repo.read("unknown"));
  await assert.rejects(() => repo.read("all", "word", -1));
  await assert.rejects(() => repo.read("all", "x".repeat(201)));
  await assert.rejects(() => repo.read("all", "word", 1000));
  assert.equal(calls, 0);
  const result = await repo.read("audio", "word", 990);
  assert.equal(result.items.length, 10);
  assert.equal(result.nextOffset, 1000);
  assert.equal(result.hasMore, false);
});
test("checklist previews preserve imported order and completion without rewriting the note", () => {
  const content =
    "A little reset.\n- [x] Take a walk\n- [ ] Read a book\n- [X] Cook\n- [ ] Rest";
  assert.deepEqual(cardText(content), {
    prose: "A little reset.",
    checks: [{ text: "Take a walk", done: true }, {
      text: "Read a book",
      done: false,
    }, { text: "Cook", done: true }],
  });
  assert.equal(content.includes("- [ ] Rest"), true);
});
