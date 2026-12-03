const notices = {
  customer: 'AI có thể mắc sai sót. Hãy đối chiếu nguồn trích dẫn và hỏi tư vấn viên khi cần quyết định về hợp đồng.',
  staff: 'Copilot có thể mắc sai sót. Hãy đối chiếu nguồn trích dẫn trước khi sử dụng.',
};

export function AiUsageNotice({ audience }: { audience: keyof typeof notices }) {
  return <p role="note" className="tw:shrink-0 tw:border-t tw:border-amber-200/80 tw:bg-amber-50 tw:px-4 tw:py-2 tw:text-xs tw:leading-5 tw:text-amber-900">
    {notices[audience]}
  </p>;
}
