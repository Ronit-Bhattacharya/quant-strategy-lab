from typing import Any, Literal
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app=FastAPI(title="Quant Strategy Deterministic Services",version="0.1.0")
app.add_middleware(CORSMiddleware,allow_origins=["http://localhost:5173"],allow_credentials=False,allow_methods=["GET","POST"],allow_headers=["Content-Type"])

class Rule(BaseModel):
    id:str; label:str; value:Any=None
    status:Literal['confirmed','extracted','inferred','missing','conflicting','unsupported']='extracted'
    source:str
class Strategy(BaseModel):
    name:str=Field(min_length=1,max_length=120)
    narrative:str=Field(min_length=10)
    rules:list[Rule]
    approved:bool=False
class ValidationIssue(BaseModel):
    code:str; severity:Literal['error','warning']; field:str; message:str
class ValidationResult(BaseModel):
    status:Literal['ready','needs_input','unsupported','invalid']
    issues:list[ValidationIssue]

@app.get('/health')
def health(): return {'status':'ok','service':'deterministic-strategy-services'}

@app.post('/actions/validate-strategy',response_model=ValidationResult)
def validate_strategy(strategy:Strategy):
    issues=[]
    for r in strategy.rules:
        if r.status=='missing' or r.value in (None,''):
            issues.append(ValidationIssue(code='MISSING_RULE',severity='error',field=r.id,message=f'{r.label} requires user confirmation.'))
        elif r.status=='conflicting':
            issues.append(ValidationIssue(code='CONFLICTING_RULE',severity='error',field=r.id,message=f'{r.label} has conflicting sources.'))
        elif r.status=='unsupported':
            issues.append(ValidationIssue(code='UNSUPPORTED_RULE',severity='error',field=r.id,message=f'{r.label} cannot be executed by an available capability.'))
    if not issues and not strategy.approved:
        issues.append(ValidationIssue(code='APPROVAL_REQUIRED',severity='error',field='approved',message='Human approval is required before execution.'))
    status='ready' if not issues else ('unsupported' if any(i.code=='UNSUPPORTED_RULE' for i in issues) else 'needs_input')
    return ValidationResult(status=status,issues=issues)

@app.post('/actions/run-backtest')
def run_backtest(strategy:Strategy):
    # Intentionally fail closed until a real market-data contract and deterministic engine are connected.
    raise HTTPException(status_code=501,detail='Backtest capability is not enabled. Connect a real market-data provider and deterministic quant engine; synthetic results are prohibited.')
