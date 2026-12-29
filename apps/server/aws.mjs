import { cloudflareIce } from './turn.mjs';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { ApiGatewayManagementApiClient, PostToConnectionCommand } from '@aws-sdk/client-apigatewaymanagementapi';
import { SSMClient, GetParameterCommand } from '@aws-sdk/client-ssm';
import { handle } from './rooms.mjs';

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TableName = process.env.TABLE;
const parameters = new SSMClient({});
let turnSecret;
const store = {
  async get(room) {
    const response = await db.send(new GetCommand({TableName, Key:{room}, ConsistentRead:true}));
    return response.Item;
  },
  async save(entry, previous) {
    const revision = previous?.revision ?? 0;
    await db.send(new PutCommand({
      TableName, Item:{...entry,revision:revision+1},
      ConditionExpression: previous ? 'revision = :revision' : 'attribute_not_exists(room)',
      ExpressionAttributeValues: previous ? {':revision':revision} : undefined
    }));
  },
  async remove(entry) {
    await db.send(new DeleteCommand({
      TableName, Key:{room:entry.room}, ConditionExpression:'revision = :revision',
      ExpressionAttributeValues:{':revision':entry.revision}
    }));
  }
};

async function iceServers() {
  if (!turnSecret) {
    const response = await parameters.send(new GetParameterCommand({
      Name:process.env.TURN_PARAMETER, WithDecryption:true
    }));
    turnSecret = response.Parameter.Value;
  }
  return cloudflareIce(process.env.TURN_KEY_ID, turnSecret);
}

export async function handler(event) {
  const {routeKey, connectionId, domainName, stage} = event.requestContext;
  if (routeKey === '$connect' || routeKey === '$disconnect') return {statusCode:200};
  const gateway = new ApiGatewayManagementApiClient({endpoint:`https://${domainName}/${stage}`});
  const notify = (id, message) => gateway.send(new PostToConnectionCommand({
    ConnectionId:id, Data:Buffer.from(JSON.stringify(message))
  }));
  try {
    const input = JSON.parse(event.body);
    const messages = await handle(store,connectionId,input);
    if (input.type === 'relay') {
      const credentials = await Promise.all(messages.map(()=>iceServers()));
      messages.forEach(([,message],i)=>{ message.iceServers = credentials[i]; });
    }
    for (const [id, message] of messages) await notify(id,message);
  } catch (error) {
    const message = error.name === 'ConditionalCheckFailedException' ? 'Room already claimed' :
      error.name === 'GoneException' ? 'Opponent disconnected' :
      ['Invalid invite','Invite expired','Room full','Invalid seat','Not a room member','Invalid message'].includes(error.message)
        ? error.message : 'Could not connect to the match';
    await notify(connectionId,{type:'error',message}).catch(()=>{});
  }
  return {statusCode:200};
}
