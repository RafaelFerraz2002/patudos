import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Public } from '../common/auth/index.js';
import { AuthThrottle, RefreshThrottle } from '../common/throttle.js';
import { AuthService } from './auth.service.js';
import {
  AuthProvidersDto,
  AuthResponseDto,
  ForgotPasswordDto,
  GoogleSignInDto,
  LoginDto,
  LogoutDto,
  RefreshDto,
  RegisterDto,
  ResetPasswordDto,
} from './dto/auth.dto.js';

@ApiTags('auth')
@Public()
@AuthThrottle()
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @ApiCreatedResponse({ type: AuthResponseDto })
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: AuthResponseDto })
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto.email, dto.password);
  }

  @Post('google')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Sign in (or sign up) with a Google ID token',
    description:
      'Signs in the linked account; links an account with the same email only when Google is authoritative for it (Gmail, or verified Workspace), removing its password and ending its other sessions (the email was never verified at registration); otherwise creates an account (needs termsVersion). Always 200 on success.',
  })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiNotFoundResponse({
    description: 'GOOGLE_SIGN_IN_DISABLED: GOOGLE_OAUTH_CLIENT_IDS is empty',
  })
  @ApiUnauthorizedResponse({ description: 'INVALID_GOOGLE_TOKEN' })
  @ApiForbiddenResponse({
    description: 'ACCOUNT_SUSPENDED, GOOGLE_EMAIL_UNVERIFIED (new account)',
  })
  @ApiConflictResponse({
    description: 'GOOGLE_LINK_REQUIRES_PASSWORD, GOOGLE_ACCOUNT_CONFLICT',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'TERMS_REQUIRED (new account without termsVersion) or VALIDATION_ERROR',
  })
  @ApiServiceUnavailableResponse({
    description:
      "SERVICE_UNAVAILABLE: Google's public certificates could not be fetched",
  })
  google(@Body() dto: GoogleSignInDto) {
    return this.auth.signInWithGoogle(dto);
  }

  @Get('providers')
  @RefreshThrottle()
  @Header('Cache-Control', 'public, max-age=300')
  @ApiOperation({ summary: 'Optional sign-in methods this server accepts' })
  @ApiOkResponse({ type: AuthProvidersDto })
  providers(): AuthProvidersDto {
    return this.auth.providers();
  }

  @Post('refresh')
  @RefreshThrottle()
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: AuthResponseDto })
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refreshToken);
  }

  @Post('logout')
  @RefreshThrottle()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async logout(@Body() dto: LogoutDto) {
    await this.auth.logout(dto.refreshToken, dto.expoPushToken);
  }

  @Post('password/forgot')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiAcceptedResponse({
    description: 'Always accepted; an email is sent only if the account exists',
  })
  async forgot(@Body() dto: ForgotPasswordDto) {
    await this.auth.forgotPassword(dto.email);
  }

  @Post('password/reset')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async reset(@Body() dto: ResetPasswordDto) {
    await this.auth.resetPassword(dto);
  }
}
