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
      .replace(/^Lectures removed: /, "Đã xóa lịch học: ");
    if (row.eventName.includes(".group_") && !title.startsWith("You have ")) {
      title = title
        .replace(
          /(\d+|an?) new (exams?|assignments?|lectures?)/gi,
          (_, n: string, noun: string) => `${viCount(n)} ${viNoun(noun)} mới`,
        )
        .replace(
          /(\d+|an?) (exam|assignment|lecture) changes?/gi,
          (_, n: string, noun: string) =>
            `${viCount(n)} thay đổi về ${viNoun(noun)}`,
        )
        .replace(
          /(\d+|an?) (exams?|assignments?|lectures?) removed/gi,
          (_, n: string, noun: string) =>
            `${viCount(n)} ${viNoun(noun)} đã xóa`,
        )
        .replace(/ on LMS$/, " trên LMS");
    }
    if (title.startsWith("You have ")) {
      title = `Bạn có ${title
        .slice(9)
        .replace(
          /(\d+|a|an) new (exams?|assignments?|lectures?)/g,
          (_, n: string, noun: string) => `${viCount(n)} ${viNoun(noun)} mới`,
        )
        .replace(
          /(\d+|a|an) changes? to your (exams|assignments|lectures)/g,
          (_, n: string, noun: string) =>
            `${viCount(n)} thay đổi về ${noun === "exams" ? "lịch thi" : noun === "assignments" ? "bài tập" : "lịch học"}`,
        )
        .replace(
          /(\d+|a|an) (exams?|assignments?|lectures?) removed/g,
          (_, n: string, noun: string) =>
            `${viCount(n)} ${viNoun(noun)} đã xóa`,
        )
        .replace(/ from the portal$/, " từ cổng sinh viên")
        .replace(/ from LMS$/, " từ LMS")}`;
    }
    const copy: Record<string, string> = {
      "We planned time for it.": "Đã xếp giờ làm bài.",
      "We planned time for them.": "Đã xếp giờ làm bài.",
      "We planned your revision.": "Đã xếp lịch ôn thi.",
      "Checked off from LMS.": "Đã xong từ LMS.",
      "Plan it before it's due.": "Đã xếp giờ làm bài.",
      "Plan them before they're due.": "Đã xếp giờ làm bài.",
      "Plan your revision now.": "Đã xếp lịch ôn thi.",
      "Check your timetable.": "Xem lịch học mới.",
      "See what changed.": "Xem có gì đổi.",
      "It's gone from your calendar.": "Đã xóa khỏi lịch.",
      "They're gone from your calendar.": "Đã xóa khỏi lịch.",
      "Synced from DLU. Tap to see it on your calendar.": "Chạm để xem lịch.",
      "Synced from DLU. Tap to see the next one on your calendar.":
        "Chạm để xem buổi tới.",
      "Synced from DLU. It's no longer on your calendar.":
        "Sync xong. Đã xóa khỏi lịch.",
      "Synced from DLU. They're no longer on your calendar.":
        "Sync xong. Đã xóa khỏi lịch.",
      "Added from your LMS. Plan the work that leads up to it.":
        "Đã xếp giờ làm bài.",
      "Added from your portal. Plan revision sessions before it.":
        "Đã xếp lịch ôn thi.",
      "The portal moved this class.": "Cổng sinh viên dời buổi học này.",
      "These classes were taken off your DLU timetable.":
        "DLU đã bỏ các buổi này.",
    };
    content = copy[content] ?? content;
  } else if (row.eventName === "timetable.ready") {
    title = title
      .replace(
        /^Timetable for semester (\d) (\S+) is available$/,
        (_, term: string, year: string) =>
          `TKB học kỳ ${term} ${year} sẵn sàng`,
      )
      .replace(
        /^Sem (\d) timetable is live$/,
        (_, term: string) => `Có TKB HK${term} rồi`,
      );
    content = content
      .replace(
        /^You may not see every week yet\. We're still syncing\.$/,
        "Đang tải thêm các tuần.",
      )
      // The old "Still syncing" copy on rows written before it went generic.
      .replace(
        /^(?:Open your calendar to see your classes|Still syncing, check back soon)\.$/,
        "Mở lịch xem buổi học.",
      );
  } else if (row.eventName === "prep.ready") {
    title = title
      .replace(/^Study plans ready$/, "Kế hoạch ôn thi sẵn rồi")
      .replace(/^Assignment plans ready$/, "Kế hoạch bài tập sẵn rồi");
    content = content
      .replace(
        /^Study plans for (\d+) exams?$/,
        (_, n: string) => `Ôn cho ${n} kỳ thi`,
      )
      .replace(
        /^Plans for (\d+) assignments?$/,
        (_, n: string) => `Lên lịch cho ${n} bài tập`,
      );
  } else if (row.eventName === "timetable.changed") {
    title = title
      .replace(/^Your timetable changed$/, "TKB đổi rồi")
      .replace(/^A new lecture$/, "Có buổi học mới")
      .replace(/^(\d+) new lectures$/, "$1 buổi học mới");
    content = content
      .replace(/^See what changed\.$/, "Xem có gì đổi.")
      .replace(/^Check your timetable\.$/, "Xem lịch học mới.");
  } else if (row.eventName.startsWith("steward.")) {
    title = stewardTitle(title);
    content =
      {
        "Open your calendar.": "Mở lịch.",
        "Retried each morning.": "Sẽ thử lại mỗi sáng.",
        "Make time for it now.": "Làm việc này ngay.",
      }[content] ?? content;
  } else if (row.eventName.startsWith("sync_moved.")) {
    title = title.replace(
      /^Moved (\d+) (?:plans?) for (.+)$/,
      (_, n: string, source: string) =>
        `Đã dời ${n} kế hoạch vì ${syncSource(source)}`,
    );
    content = content.replace(/^Open your calendar\.$/, "Mở lịch.");
  } else if (row.eventName.startsWith("sync_conflict.")) {
    title = title
      .replace(
        /^(\d+) (?:tasks?|plans?) clash(?:es)? with (.+)$/,
        (_, n: string, source: string) =>
          `${n} kế hoạch trùng với ${syncSource(source)}`,
      )
      .replace(
        /^Schedule conflicts after syncing (.+)$/,
        (_, source: string) =>
          `Trùng lịch sau khi đồng bộ ${syncSource(source)}`,
      );
    content = content
      .replace(/^Reschedule them now\?$/, "Xếp lại ngay?")
      .replace(
        /^After syncing with (.+), we detected (.+) with your own (?:tasks|plans)\. Reschedule them all\?$/,
        (_, source: string, count: string) =>
          `Sau khi đồng bộ ${syncSource(source)}, có ${count.replace(/conflicts?/g, "lịch trùng")} với kế hoạch của bạn. Sắp xếp lại tất cả?`,
      );
  }
  return { ...row, title, content };
}

/** A steward toast title: the reason verb with the plan's title, or the count. */
function stewardTitle(title: string): string {
  const verb = /^(Moved|Shortened|Split|Deferred) (.+)$/.exec(title);
  if (verb) {
    const vi = {
      Moved: "Đã dời",
      Shortened: "Đã rút",
      Split: "Đã chia",
      Deferred: "Đã hoãn",
    }[verb[1]];
    return `${vi} ${verb[2]}`;
  }
  return title
    .replace(/^(.+) is late$/, "$1 trễ hạn")
    .replace(/^(\d+) plans changed$/, "$1 việc đã thay đổi")
    .replace(/^(\d+) plans? today$/, "$1 việc hôm nay");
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
