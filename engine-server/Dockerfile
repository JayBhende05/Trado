FROM node:20-alpine

WORKDIR /usr/src/app

COPY package.json package-lock.json ./
RUN npm ci
RUN npm install typescript

COPY tsconfig.json ./
COPY src ./src

RUN npm run build


CMD ["npm", "run", "start-engine-server"]
