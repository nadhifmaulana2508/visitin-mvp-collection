<?php

$creditWorkflow = null;

switch ($action) {
    case 'credit_workflow_bootstrap':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->bootstrap();
        break;
    case 'credit_workflow_products':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->products();
        break;
    case 'credit_workflow_product_save':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->saveProduct(readJsonBody());
        break;
    case 'credit_workflow_product_requirements':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->productRequirements($_GET);
        break;
    case 'credit_workflow_product_requirement_save':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->saveProductRequirement(readJsonBody());
        break;
    case 'credit_workflow_create':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->create(readJsonBody());
        break;
    case 'credit_workflow_list':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->list($_GET);
        break;
    case 'credit_workflow_agenda':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->agenda();
        break;
    case 'credit_workflow_detail':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->detail($_GET);
        break;
    case 'credit_workflow_assign':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->assign(readJsonBody());
        break;
    case 'credit_workflow_follow_up':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->followUp(readJsonBody());
        break;
    case 'credit_workflow_survey_complete':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->completeSurvey(readJsonBody());
        break;
    case 'credit_workflow_pipeline_analysis_upload':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->uploadPipelineAnalysis(readJsonBody());
        break;
    case 'credit_workflow_pipeline_committee_upload':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->uploadPipelineCommittee(readJsonBody());
        break;
    case 'credit_workflow_pipeline_analysis_file':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->pipelineAnalysisFile($_GET);
        break;
    case 'credit_workflow_pipeline_committee_file':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->pipelineCommitteeFile($_GET);
        break;
    case 'credit_workflow_collection_start':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->startCollection(readJsonBody());
        break;
    case 'credit_workflow_collection_item':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->updateCollectionItem(readJsonBody());
        break;
    case 'credit_workflow_collection_submit':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->submitCollection(readJsonBody());
        break;
    case 'credit_workflow_collection_approve':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->approveCollection(readJsonBody());
        break;
    case 'credit_workflow_collection_file':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->collectionFile($_GET);
        break;
    case 'credit_workflow_followup_photo':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->followUpPhoto($_GET);
        break;
    case 'credit_workflow_rac':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->saveRac(readJsonBody());
        break;
    case 'credit_workflow_finalize':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->finalize(readJsonBody());
        break;
    default:
        return false;
}

return true;
