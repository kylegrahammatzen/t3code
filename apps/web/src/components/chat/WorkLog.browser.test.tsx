import "~/index.css";
import { expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { WorkLogList, WorkLogRow } from "./WorkLog";

it("starts child icons under the first word of their parent row", async () => {
  await using screen = await render(
    <>
      <WorkLogRow icon={<svg className="size-4" />} label={<span>Ran a command</span>} />
      <WorkLogList>
        <WorkLogRow icon={<svg data-testid="child" className="size-4" />} label="Checked it" />
      </WorkLogList>
    </>,
  );
  const left = (element: Element) => element.getBoundingClientRect().left;
  expect(left(screen.getByTestId("child").element())).toBeCloseTo(
    left(screen.getByText("Ran a command").element()),
    0,
  );
});
