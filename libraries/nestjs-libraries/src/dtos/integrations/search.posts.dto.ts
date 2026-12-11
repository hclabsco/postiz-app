import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class SearchPostsDto {
  @IsString()
  @IsNotEmpty()
  q: string;

  @IsOptional()
  @IsIn(['KEYWORD', 'TAG'])
  mode: 'KEYWORD' | 'TAG' = 'KEYWORD';

  @IsOptional()
  @IsIn(['TOP', 'RECENT'])
  type: 'TOP' | 'RECENT' = 'TOP';
}
