'use client';

import React, { FC, useCallback, useState } from 'react';
import dayjs from 'dayjs';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { Input } from '@gitroom/react/form/input';
import { Select } from '@gitroom/react/form/select';
import { Button } from '@gitroom/react/form/button';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

export interface SearchPostResult {
  id: string;
  text: string;
  permalink: string;
  username: string;
  timestamp: string;
}

// Public posts of the platform found by keyword or topic tag, read live: the
// user picks one and replies to it from the post composer
export const SearchPostsModal: FC<{
  integrationId: string;
  onReply: (result: SearchPostResult) => void;
}> = (props) => {
  const { integrationId, onReply } = props;
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const [q, setQ] = useState('');
  const [mode, setMode] = useState<'KEYWORD' | 'TAG'>('KEYWORD');
  const [type, setType] = useState<'TOP' | 'RECENT'>('TOP');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchPostResult[] | undefined>();

  const search = useCallback(async () => {
    if (!q.trim()) {
      return;
    }
    setLoading(true);
    try {
      const params = new URLSearchParams({ q: q.trim(), mode, type });
      const response = await fetch(
        `/integrations/${integrationId}/threads/search?${params.toString()}`
      );
      if (!response.ok) {
        toaster.show(
          t('search_posts_failed', 'The search failed, try again'),
          'warning'
        );
        return;
      }
      setResults(await response.json());
    } finally {
      setLoading(false);
    }
  }, [q, mode, type, integrationId]);

  return (
    <div className="flex flex-col gap-[16px] w-full" data-testid="search-posts">
      <form
        className="flex flex-col gap-[12px]"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <Input
          name="q"
          disableForm={true}
          label={t('search_posts_query', 'Keyword or topic tag')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="flex gap-[12px]">
          <div className="flex-1">
            <Select
              name="mode"
              disableForm={true}
              label={t('search_posts_mode', 'Search by')}
              value={mode}
              onChange={(e) => setMode(e.target.value as 'KEYWORD' | 'TAG')}
            >
              <option value="KEYWORD">{t('keyword', 'Keyword')}</option>
              <option value="TAG">{t('topic_tag', 'Topic tag')}</option>
            </Select>
          </div>
          <div className="flex-1">
            <Select
              name="type"
              disableForm={true}
              label={t('search_posts_sort', 'Show')}
              value={type}
              onChange={(e) => setType(e.target.value as 'TOP' | 'RECENT')}
            >
              <option value="TOP">{t('top', 'Top')}</option>
              <option value="RECENT">{t('recent', 'Recent')}</option>
            </Select>
          </div>
        </div>
        <Button type="submit" loading={loading} disabled={!q.trim()}>
          {t('search', 'Search')}
        </Button>
      </form>

      {results && !results.length && (
        <div className="text-[14px] text-textItemBlur">
          {t('search_posts_empty', 'No posts found')}
        </div>
      )}

      {!!results?.length && (
        <div className="flex flex-col gap-[8px] max-h-[50vh] overflow-y-auto">
          {results.map((result) => (
            <div
              key={result.id}
              data-testid="search-posts-result"
              className="flex gap-[12px] items-start border border-newTableBorder rounded-[8px] p-[12px]"
            >
              <div className="flex-1 min-w-0 flex flex-col gap-[4px]">
                <div className="flex gap-[8px] text-[13px] text-textItemBlur">
                  <span className="font-[600] text-textColor">
                    @{result.username}
                  </span>
                  <span>{dayjs(result.timestamp).format('YYYY-MM-DD HH:mm')}</span>
                  <a
                    href={result.permalink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                  >
                    {t('open', 'Open')}
                  </a>
                </div>
                <div className="text-[14px] whitespace-pre-wrap line-clamp-3 break-words">
                  {result.text}
                </div>
              </div>
              <Button className="shrink-0" onClick={() => onReply(result)}>
                {t('reply', 'Reply')}
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
