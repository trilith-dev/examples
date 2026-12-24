# Copyright The Trilith Authors
# SPDX-License-Identifier: MIT-0

# Both base images are pinned by digest. Update the digests on purpose, after
# reading the new releases' notes, and build again.

# The build stage has the SDK. Nothing from it is in the image that runs.
FROM mcr.microsoft.com/dotnet/sdk:10.0@sha256:75e4e163eab3277548a21815b44d3ac4aef3ecfd86150ab7543ba9074555dc2e AS build
ENV DOTNET_CLI_TELEMETRY_OPTOUT=1 \
    DOTNET_NOLOGO=1
WORKDIR /src
COPY Visits.csproj Program.cs ./
RUN dotnet publish Visits.csproj -c Release -o /out

# The chiseled runtime has no shell and no package manager, and its user is 1654.
FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled@sha256:b0d2fb5222beaf8dd6501192a8cafbef42a04fcfcc72602ecd4c4e756aacc2fb
WORKDIR /app
COPY --from=build /out ./

# Trilith sets PORT. The default is here for a local run. The diagnostics socket
# is off, because .NET would otherwise create it in /tmp at every start.
ENV PORT=8080 \
    ASPNETCORE_ENVIRONMENT=Production \
    DOTNET_EnableDiagnostics=0

# A numeric user: Trilith refuses an image that runs as root.
USER 1654:1654

EXPOSE 8080

# Program.cs reads PORT and listens on 0.0.0.0.
ENTRYPOINT ["dotnet", "visits.dll"]
