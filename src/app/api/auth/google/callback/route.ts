import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { Role } from '@/lib/enums';
import {
  ACCESS_TOKEN_COOKIE,
  OAUTH_STATE_COOKIE,
  REFRESH_TOKEN_COOKIE,
  ROLE_HOME_PATH,
} from '@/lib/constants';
import { exchangeCodeForProfile } from '@/services/auth/google-oauth';
import { createAccessToken } from '@/services/auth/access-token';
import { issueRefreshToken } from '@/services/auth/refresh-token';
import { accessTokenCookieOptions, refreshTokenCookieOptions } from '@/services/auth/cookie-options';
import { withLogging } from "../../../../../lib/api-logger";
import { publicUrl } from "@/lib/public-url";

export let GET = withLogging(async function(request: NextRequest) {
    const failureUrl = publicUrl(request, '/login');
    failureUrl.searchParams.set('error', 'google_failed');

    const code = request.nextUrl.searchParams.get('code');
    const state = request.nextUrl.searchParams.get('state');
    const expectedState = request.cookies.get(OAUTH_STATE_COOKIE)?.value;

    if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(failureUrl);
    }

    const profile = await exchangeCodeForProfile(code);
    if (!profile) {
    return NextResponse.redirect(failureUrl);
    }

    let user = await prisma.user.findUnique({ where: { email: profile.email } });

    if (!user) {
    user = await prisma.user.create({
      data: {
        name: profile.name,
        email: profile.email,
        role: Role.STUDENT,
        googleId: profile.googleId,
        emailVerified: true,
        studentProfile: { create: {} },
      },
    });
    } else if (!user.isActive) {
    const inactiveUrl = publicUrl(request, '/login');
    inactiveUrl.searchParams.set('error', 'account_inactive');
    return NextResponse.redirect(inactiveUrl);
    } else if (!user.googleId) {
    user = await prisma.user.update({
      where: { id: user.id },
      data: { googleId: profile.googleId, emailVerified: true },
    });
    }

    const [accessToken, refreshToken] = await Promise.all([
    createAccessToken(user.id, user.role),
    issueRefreshToken(user.id),
    ]);

    const response = NextResponse.redirect(publicUrl(request, ROLE_HOME_PATH[user.role]));
    response.cookies.set(ACCESS_TOKEN_COOKIE, accessToken, accessTokenCookieOptions());
    response.cookies.set(REFRESH_TOKEN_COOKIE, refreshToken, refreshTokenCookieOptions());
    response.cookies.delete(OAUTH_STATE_COOKIE);

    return response;
    });
