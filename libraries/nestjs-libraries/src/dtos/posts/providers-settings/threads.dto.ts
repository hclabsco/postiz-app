import { IsBoolean, IsOptional, IsString, Matches } from 'class-validator';
import { JSONSchema } from 'class-validator-jsonschema';

export class ThreadsDto {
  @IsOptional()
  @IsBoolean()
  @JSONSchema({
    description:
      'Labels the post as AI generated (Threads shows the "AI info" label). Works for text, image, video and carousel posts.',
  })
  made_with_ai?: boolean;

  @IsOptional()
  @IsString()
  @Matches(/^\d+$/)
  @JSONSchema({
    description:
      'Threads media ID of another post to publish this one as a reply under (any account). Needs reply_to_permalink.',
  })
  reply_to_id?: string;

  @IsOptional()
  @IsString()
  @JSONSchema({
    description:
      'Link of the post reply_to_id names (https://www.threads.com/@user/post/CODE). The post is read back by ID and refused when its permalink is another post.',
  })
  reply_to_permalink?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9]+$/)
  @JSONSchema({
    description:
      'GIPHY GIF id to attach (the id field of the GIPHY API, also the last part of a giphy.com/gifs link). Text posts and replies only: refused with media.',
  })
  gif_id?: string;
}
