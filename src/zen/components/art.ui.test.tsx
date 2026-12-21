import { render, screen } from "@testing-library/react-native";
import { processColor } from "react-native";
import { artOf, Logo, TypeArt } from "./art";
import { task } from "../../../test/factories";

type J = { type: string; props: Record<string, any>; children: unknown[] | null };
const nodes = (j: unknown): J[] => (!j || typeof j === "string" ? [] : Array.isArray(j) ? j.flatMap(nodes) : [j as J, ...nodes((j as J).children)]);
const of = (type: string) => nodes(screen.toJSON()).filter((n) => n.type === type);
const paint = (c: string) => ({ type: 0, payload: processColor(c) });

describe("Logo", () => {
  // The logo is the Z serpent (currents.js MARKS.serpent): one ink body and a koi head; mono drops the koi, white is for art.
  it("is the serpent: an ink body and a koi head; mono and white paint the head in their own ink", async () => {
    for (const [mode, body, head] of [["color", "#123456", "#ff8a5c"], ["mono", "#123456", "#123456"], ["white", "#fff", "#ff8a5c"]] as const) {
      await render(<Logo mode={mode} color="#123456" />);
      const strokes = of("RNSVGPath").filter((p) => p.props.stroke);
      expect(strokes.at(-1)!.props.stroke).toEqual(paint(body));
      expect(of("RNSVGCircle")[0].props.fill).toEqual(paint(head));
    }
  });
  it("is an svg of its own size in every state; load is the turning coil and err the murmuration", async () => {
    await render(<Logo size={40} />);
    expect(of("RNSVGSvgView")[0].props.width).toBe(40);
    await render(<Logo size={40} state="load" />);
    expect(of("RNSVGSvgView")[0].props.width).toBe(40);
    expect(of("RNSVGPath")[0].props.strokeWidth).toBe(6); // the coil's body
    await render(<Logo size={40} state="err" />);
    expect(of("RNSVGCircle").length).toBeGreaterThan(40); // 46 specks and the koi
  });
});

describe("artOf", () => {
  it("each type keeps its own palette: exam is not assignment, and each prep has its own", () => {
    expect(artOf(task({ fixed: "exam" }))).toBe("exam");
    expect(artOf(task({ forId: "dlu:portal:exam:9" }))).toBe("exam_prep");
    expect(artOf(task({ forId: "dlu:lms:a1" }))).toBe("assignment_prep");
    expect(artOf(task({ source: "dlu", id: "dlu:lms:a1", deadline: 5 }))).toBe("assignment");
  });
  it("a personal task keeps its kind's palette, with or without a deadline", () => {
    expect(artOf(task({ kind: "work" }))).toBe("night");
    expect(artOf(task({ kind: "work", deadline: 5 }))).toBe("night");
  });
});

describe("TypeArt", () => {
  it("paints a ground and two radial fields, each seen through a stripe mask", async () => {
    await render(<TypeArt type="lecture" w={100} h={100} dir="v" />);
    expect(of("RNSVGLinearGradient")).toHaveLength(1);
    expect(of("RNSVGRadialGradient")).toHaveLength(3);
    expect(of("RNSVGMask")).toHaveLength(2);
    expect(of("RNSVGPattern")).toHaveLength(0);
  });
  it("gives each instance its own gradient id", async () => {
    await render(<><TypeArt type="plan" /><TypeArt type="plan" /></>);
    const ids = of("RNSVGLinearGradient").map((g) => g.props.name);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });
});
