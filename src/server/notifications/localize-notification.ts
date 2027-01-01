const viNoun = (noun: string) =>
  noun.startsWith("exam")
    ? "lịch thi"
    : noun.startsWith("assignment")
      ? "bài tập"
      : "buổi học";
/** "a" and "an" read as one; digits pass through. */
const viCount = (n: string) => (/^an?$/i.test(n) ? "1" : n);

/** Translates only the known generated framing; user and upstream titles stay intact. */
export function localizeNotification<
  T extends { eventName: string; title: string; content: string },
>(row: T, lang?: string): T {
  if (!/^vi/i.test(lang ?? "")) return row;
  let { title, content } = row;
  if (/^(assignment|exam|lecture)\./.test(row.eventName)) {
    title = title
      .replace(/^New assignment: /, "Bài tập mới: ")
      .replace(/^New exam: /, "Lịch thi mới: ")
      .replace(/^Assignment done: /, "Đã nộp bài: ")
      .replace(/^Updated: /, "Đã cập nhật: ")
      .replace(/^Lectures removed: /, "Đã xóa buổi học: ");
    if (row.eventName.includes(".group_") && !title.startsWith("You have ")) {
      title = title
        .replace(
          /(\d+|an?) new (exams?|assignments?|lectures?)/gi,
          (_, n: string, noun: string) => `${viCount(n)} ${viNoun(noun)} mới`,
        )
        .replace(
          /(\d+|an?) (exam|assignment|lecture) changes?/gi,
          (_, n: string, noun: string) =>
            `${viCount(n)} ${viNoun(noun)} thay đổi`,
        )
        .replace(
          /(\d+|an?) (exams?|assignments?|lectures?) removed/gi,
          (_, n: string, noun: string) =>
            `${viCount(n)} ${viNoun(noun)} đã xóa`,
        )
        .replace(/ on LMS$/, " trên LMS");
    }
    if (title.startsWith("You have ")) {
      title = title
        .slice(9)
        .replace(
          /(\d+|a|an) new (exams?|assignments?|lectures?)/g,
          (_, n: string, noun: string) => `${viCount(n)} ${viNoun(noun)} mới`,
        )
        .replace(
          /(\d+|a|an) changes? to your (exams|assignments|lectures)/g,
          (_, n: string, noun: string) =>
            `${viCount(n)} ${viNoun(noun)} thay đổi`,
        )
        .replace(
          /(\d+|a|an) (exams?|assignments?|lectures?) removed/g,
          (_, n: string, noun: string) =>
            `${viCount(n)} ${viNoun(noun)} đã xóa`,
        )
        .replace(/ from the portal$/, " từ Online")
        .replace(/ from LMS$/, " từ LMS");
    }
    const copy: Record<string, string> = {
      "We planned time for it.": "zen đã xếp giờ làm",
      "We planned time for them.": "zen đã xếp giờ làm",
      "We planned your revision.": "zen đã xếp buổi ôn",
      "Checked off from LMS.": "zen đã đánh dấu xong",
      "Plan it before it's due.": "zen đã xếp giờ làm",
      "Plan them before they're due.": "zen đã xếp giờ làm",
      "Plan your revision now.": "zen đã xếp buổi ôn",
      "Check your timetable.": "Xem trên lịch",
      "See what changed.": "Xem trên lịch",
      "It's gone from your calendar.": "Trường vừa thay đổi lịch",
      "They're gone from your calendar.": "Trường vừa thay đổi lịch",
      "Synced from DLU. Tap to see it on your calendar.": "Xem trên lịch",
      "Synced from DLU. Tap to see the next one on your calendar.":
        "Xem buổi tới trên lịch",
      "Synced from DLU. It's no longer on your calendar.":
        "Trường vừa thay đổi lịch",
      "Synced from DLU. They're no longer on your calendar.":
        "Trường vừa thay đổi lịch",
      "Added from your LMS. Plan the work that leads up to it.":
        "zen đã xếp giờ làm",
      "Added from your portal. Plan revision sessions before it.":
        "zen đã xếp buổi ôn",
      "The portal moved this class.": "Trường đã dời buổi học này",
      "These classes were taken off your DLU timetable.":
        "Trường đã bỏ các buổi này",
    };
    content = copy[content] ?? content;
  } else if (row.eventName === "timetable.ready") {
    title = title
      .replace(
        /^Timetable for semester (\d) (\S+) is available$/,
        (_, term: string, year: string) =>
          `Đã có thời khóa biểu học kỳ ${term} ${year}`,
      )
      .replace(
        /^Sem (\d) timetable is live$/,
        (_, term: string) => `Đã có thời khóa biểu học kỳ ${term}`,
      );
    content = content
      .replace(
        /^You may not see every week yet\. We're still syncing\.$/,
        "zen đang tải các tuần còn lại",
      )
      // The old "Still syncing" copy on rows written before it went generic.
      .replace(
        /^(?:Open your calendar to see your classes|Still syncing, check back soon)\.$/,
        "Xem trên lịch",
      );
  } else if (row.eventName === "prep.ready") {
    title = title
      .replace(/^Study plans ready$/, "Đã xếp lịch ôn thi")
      .replace(/^Assignment plans ready$/, "Đã xếp giờ làm bài tập");
    content = content
      .replace(
        /^Study plans for (\d+) exams?$/,
        (_, n: string) => `${n} môn thi`,
      )
      .replace(
        /^Plans for (\d+) assignments?$/,
        (_, n: string) => `${n} bài tập`,
      );
  } else if (row.eventName === "timetable.changed") {
    title = title
      .replace(/^Your timetable changed$/, "Thời khóa biểu thay đổi")
      .replace(/^A new lecture$/, "Có buổi học mới")
      .replace(/^(\d+) new lectures$/, "$1 buổi học mới");
    content = content
      .replace(/^See what changed\.$/, "Xem trên lịch")
      .replace(/^Check your timetable\.$/, "Xem trên lịch");
  } else if (row.eventName.startsWith("steward.")) {
    title = stewardTitle(title);
    content =
      {
        "Open your calendar.": "Xem trên lịch",
        "Retried each morning.": "zen sẽ thử lại mỗi sáng",
        "Make time for it now.": "Nên làm ngay",
      }[content] ?? content.replace(/^Moved (\d+) unfinished plans?\.$/, "zen đã dời $1 việc chưa xong");
  } else if (row.eventName.startsWith("sync_moved.")) {
    title = title.replace(
      /^Moved (\d+) (?:plans?) for (.+)$/,
      (_, n: string, source: string) =>
        `Đã dời ${n} việc vì trùng ${syncSource(source)}`,
    );
    content = content.replace(/^Open your calendar\.$/, "Xem trên lịch");
  } else if (row.eventName.startsWith("sync_conflict.")) {
    title = title
      .replace(
        /^(\d+) (?:tasks?|plans?) clash(?:es)? with (.+)$/,
        (_, n: string, source: string) =>
          `${n} việc trùng giờ với ${syncSource(source)}`,
      )
      .replace(
        /^Schedule conflicts after syncing (.+)$/,
        (_, source: string) =>
          `Trùng giờ với ${syncSource(source)}`,
      );
    content = content
      .replace(/^Reschedule them now\?$/, "Xếp lại giờ ngay?")
      .replace(
        /^After syncing with (.+), we detected (.+) with your own (?:tasks|plans)\. Reschedule them all\?$/,
        (_, source: string, count: string) =>
          `Sau khi đồng bộ ${syncSource(source)}, có ${count.replace(/conflicts?/g, "lịch trùng")} với việc của bạn. Xếp lại hết?`,
      );
  }
  // Older fee notices ended in the raw payment link.
  if (row.eventName === "fees.owed") content = content.replace(/\s*https?:\/\/\S+$/, "");
  return { ...row, title, content };
}

/** A steward toast title: the reason verb with the plan's title, or the count. */
function stewardTitle(title: string): string {
  const verb = /^(Moved|Shortened|Split|Deferred) (.+)$/.exec(title);
  if (verb) {
    const vi = {
      Moved: "Đã dời",
      Shortened: "Đã rút ngắn",
      Split: "Đã chia nhỏ",
      Deferred: "Đã dời",
    }[verb[1]];
    return `${vi} ${verb[2]}`;
  }
  return title
    .replace(/^(.+) is late$/, "$1 trễ hạn")
    .replace(/^(\d+) plans changed$/, "$1 việc thay đổi")
    .replace(/^(\d+) plans? today$/, "$1 việc hôm nay")
    .replace(/^No plans today$/, "Hôm nay không có việc");
}

/** The source named in sync copy, in Vietnamese. */
function syncSource(source: string): string {
  if (source === "your timetable") return "thời khóa biểu";
  if (source === "your exams" || source === "your exam schedule")
    return "lịch thi";
  if (source === "LMS deadlines") return "hạn nộp LMS";
  if (source === "your phone calendar") return "lịch trên điện thoại";
  return source;
}
