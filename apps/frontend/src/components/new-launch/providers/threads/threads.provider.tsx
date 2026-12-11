'use client';

import {
  PostComment,
  withProvider,
} from '@gitroom/frontend/components/new-launch/providers/high.order.provider';
import { ThreadFinisher } from '@gitroom/frontend/components/new-launch/finisher/thread.finisher';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useSettings } from '@gitroom/frontend/components/launches/helpers/use.values';
import { ThreadsDto } from '@gitroom/nestjs-libraries/dtos/posts/providers-settings/threads.dto';
import { Checkbox } from '@gitroom/react/form/checkbox';
import { useWatch } from 'react-hook-form';
const SettingsComponent = () => {
  const t = useT();
  const { register, control } = useSettings();
  const replyTo = useWatch({ control, name: 'reply_to_permalink' });

  return (
    <>
      {!!replyTo && (
        <div className="mb-5 text-[14px]" data-testid="threads-reply-to">
          {t('replying_to', 'Replying to')}{' '}
          <a
            href={replyTo}
            target="_blank"
            rel="noopener noreferrer"
            className="underline break-all"
          >
            {replyTo}
          </a>
        </div>
      )}
      <div className="mb-5">
        <Checkbox
          label={t('label_made_with_ai', 'Made with AI')}
          {...register('made_with_ai')}
        />
      </div>

      <ThreadFinisher />
    </>
  );
};

export default withProvider({
  postComment: PostComment.POST,
  minimumCharacters: [],
  SettingsComponent: SettingsComponent,
  CustomPreviewComponent: undefined,
  dto: ThreadsDto,
  maximumCharacters: 500,
});
