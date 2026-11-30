import { StyleSheet } from "react-native";
import { render, screen } from "@testing-library/react-native";
import { SittingList } from "./sittings";
import { t } from "@/lib/i18n";
import { day } from "@/lib/when";
import { at, DAY, TODAY, task } from "../../test/factories";

type J = { type: string; props: Record<string, unknown>; children: unknown[] | null };
const nodes = (j: unknown): J[] => (!j || typeof j === "string" ? [] : Array.isArray(j) ? j.flatMap(nodes) : [j as J, ...nodes((j as J).children)]);
const styleOf = (n: { props: { style?: unknown } }) => (StyleSheet.flatten(n.props.style as never) ?? {}) as Record<string, unknown>;

describe("SittingList", () => {
  it("lists every future sitting at once under Các buổi, one grouped row each", async () => {
    const sits = [1, 2, 3].map((i) => task({ id: `p#${i}`, parentId: "p", start: at(9, 0, TODAY + i * DAY), end: at(10, 0, TODAY + i * DAY) }));
    await render(<SittingList sits={sits} canDrop onTime={jest.fn()} onDrop={jest.fn()} onSettle={jest.fn()} />);

    expect(screen.getByText(t("sittings"))).toBeTruthy();
    for (const k of sits) expect(screen.getByLabelText(day(k.start!, 0))).toBeTruthy();
    expect(screen.queryByText(/buổi sau/i)).toBeNull();
    expect(screen.queryByText(t("soon"))).toBeNull(); // no "Sắp tới": the row is its day and times only
    expect(screen.queryByText(/Thêm buổi/)).toBeNull(); // zen places sittings itself

    // the grouped list: one wrapper per row (rows divided by hairlines, no gap between them)
    const list = nodes(screen.toJSON()).find((n) => n.type === "View" && styleOf(n).borderRadius === 22 && (n.children ?? []).length >= 3);
    expect(list).toBeTruthy();
  });
});
